import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client.js";
import { ChunkingService } from "../../src/chunking/chunking.service.js";

describe("ChunkingService — persistência e proveniência", () => {
  let prisma: PrismaClient;
  const documentIds: string[] = [];

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL obrigatório.");
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
    await prisma.$connect();
  });
  afterAll(async () => {
    // Clean up only rows created by this suite (not the user's development data).
    for (const documentId of documentIds) {
      const extractions = await prisma.extractionRun.findMany({
        where: { documentId },
        select: { id: true },
      });
      const extractionIds = extractions.map((e) => e.id);
      const processings = await prisma.processingRun.findMany({
        where: { extractionRunId: { in: extractionIds } },
        select: { id: true },
      });
      const runIds = processings.map((r) => r.id);
      const chunks = await prisma.chunk.findMany({
        where: { processingRunId: { in: runIds } }, select: { id: true },
      });
      await prisma.chunkSpan.deleteMany({ where: { chunkId: { in: chunks.map((c) => c.id) } } });
      await prisma.chunk.deleteMany({ where: { processingRunId: { in: runIds } } });
      await prisma.processingRun.deleteMany({ where: { id: { in: runIds } } });
      await prisma.page.deleteMany({ where: { extractionRunId: { in: extractionIds } } });
      await prisma.extractionRun.deleteMany({ where: { documentId } });
      await prisma.document.delete({ where: { id: documentId } });
    }
    await prisma?.$disconnect();
  });

  async function seed(status: "READY" | "PROCESSING" = "READY") {
    const documentId = randomUUID();
    documentIds.push(documentId);
    const document = await prisma.document.create({
      data: {
        id: documentId, title: "Chunking integration", originalFilename: "fixture.pdf",
        storageKey: `tests/${documentId}.pdf`, sha256: "c".repeat(64), sizeBytes: 120n,
      },
    });
    const run = await prisma.extractionRun.create({
      data: {
        documentId: document.id, status,
        extractorName: "fixture", extractorVersion: "1",
        pages: { create: [
          { number: 1, content: "Página um: ABC DEF. " },
          { number: 2, content: "Página dois: GHI JKL 😀." },
        ] },
      },
      include: { pages: true },
    });
    return run;
  }

  it("salva Chunk e ChunkSpan com offsets reversíveis, criando versões independentes", async () => {
    const extraction = await seed();
    const service = new ChunkingService(prisma as never);
    const options = { chunkSize: 26, chunkOverlap: 5, unit: "CHARACTER" as const };
    const first = await service.process(extraction.id, options);
    const second = await service.process(extraction.id, { ...options, chunkSize: 17 });
    expect(first.status).toBe("READY");
    expect(first.chunkCount).toBeGreaterThan(1);
    expect(first.processingRunId).not.toBe(second.processingRunId);

    const run = await service.get(first.processingRunId);
    expect(run.status).toBe("READY");
    expect(run.chunkingStrategy).toBe("recursive-character");
    expect(run.chunkUnit).toBe("CHARACTER");
    expect(run.chunkSize).toBe(26);
    expect(run.chunkOverlap).toBe(5);
    expect(run.chunks).toHaveLength(first.chunkCount);
    const pageMap = new Map(extraction.pages.map((p) => [p.id, p]));

    for (const chunk of run.chunks) {
      const source = chunk.spans.map((span) => {
        expect(span.page.extractionRunId).toBe(extraction.id);
        const page = pageMap.get(span.pageId)!;
        const part = page.content.slice(span.pageStartOffset, span.pageEndOffset);
        expect(part).toBe(chunk.content.slice(span.chunkStartOffset, span.chunkEndOffset));
        return part;
      }).join("");
      expect(source).toBe(chunk.content);
    }
    expect(run.chunks.some((chunk) => chunk.spans.length > 1)).toBe(true);
    expect((await service.get(second.processingRunId)).chunkSize).toBe(17);
  });

  it("impede processar uma extração que ainda não está READY", async () => {
    const extraction = await seed("PROCESSING");
    const service = new ChunkingService(prisma as never);
    await expect(service.process(extraction.id, {
      chunkSize: 20, chunkOverlap: 0, unit: "CHARACTER",
    })).rejects.toThrow("READY");
    expect(await prisma.processingRun.count({ where: { extractionRunId: extraction.id } })).toBe(0);
  });
  it("retoma processamento interrompido sem duplicar chunks", async () => {
    const extraction = await seed();
    const service = new ChunkingService(prisma as never);
    const run = await service.prepare(extraction.id, {
      chunkSize: 22, chunkOverlap: 4, unit: "CHARACTER",
    });

    // Simulate a worker that died after claiming the run, before committing chunks.
    await prisma.processingRun.update({
      where: { id: run.processingRunId },
      data: { status: "PROCESSING", startedAt: new Date() },
    });

    const recovered = await service.execute(run.processingRunId);
    expect(recovered.status).toBe("READY");
    expect(recovered.chunkCount).toBeGreaterThan(1);
    const again = await service.execute(run.processingRunId);
    expect(again).toEqual(recovered);
    expect(await prisma.chunk.count({ where: { processingRunId: run.processingRunId } }))
      .toBe(recovered.chunkCount);
  });

  it("serializa duas tentativas simultâneas da mesma ProcessingRun", async () => {
    const extraction = await seed();
    const service = new ChunkingService(prisma as never);
    const run = await service.prepare(extraction.id, {
      chunkSize: 19, chunkOverlap: 3, unit: "CHARACTER",
    });

    const [first, second] = await Promise.all([
      service.execute(run.processingRunId),
      service.execute(run.processingRunId),
    ]);

    expect(first.status).toBe("READY");
    expect(second).toEqual(first);
    const chunks = await prisma.chunk.findMany({
      where: { processingRunId: run.processingRunId },
      include: { spans: true },
    });
    expect(chunks).toHaveLength(first.chunkCount);
    expect(new Set(chunks.map((chunk) => chunk.chunkIndex)).size).toBe(chunks.length);
    expect(chunks.every((chunk) => chunk.spans.length > 0)).toBe(true);
  });

});
