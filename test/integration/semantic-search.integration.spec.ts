import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client.js";
import { SemanticSearchService } from "../../src/search/semantic-search.service.js";
import { ChunkEmbeddingStorageService } from "../../src/embeddings/chunk-embedding-storage.service.js";
import { EmbeddingService } from "../../src/embeddings/embedding.service.js";
import type { EmbeddingProvider } from "../../src/embeddings/embedding-provider.js";

const model = { provider: "fixture-search", modelName: "cosine-1536", dimensions: 1536 };
const vector = (x: number, y: number) => Array.from({ length: 1536 }, (_, i) => i === 0 ? x : i === 1 ? y : 0);

describe("SemanticSearchService — pgvector cosine", () => {
  let prisma: PrismaClient;
  const documentIds: string[] = [];
  const modelIds = new Set<string>();

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL obrigatório para integração.");
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
    await prisma.$connect();
  });

  afterAll(async () => {
    for (const documentId of documentIds) {
      const extractions = await prisma.extractionRun.findMany({
        where: { documentId }, select: { id: true },
      });
      const extractionIds = extractions.map((e) => e.id);
      const runs = await prisma.processingRun.findMany({
        where: { extractionRunId: { in: extractionIds } },
        select: { id: true },
      });
      const runIds = runs.map((r) => r.id);
      const chunks = await prisma.chunk.findMany({
        where: { processingRunId: { in: runIds } }, select: { id: true },
      });
      const chunkIds = chunks.map((c) => c.id);
      await prisma.chunkEmbedding.deleteMany({ where: { chunkId: { in: chunkIds } } });
      await prisma.chunkSpan.deleteMany({ where: { chunkId: { in: chunkIds } } });
      await prisma.chunk.deleteMany({ where: { processingRunId: { in: runIds } } });
      await prisma.processingRun.deleteMany({ where: { id: { in: runIds } } });
      await prisma.page.deleteMany({ where: { extractionRunId: { in: extractionIds } } });
      await prisma.extractionRun.deleteMany({ where: { documentId } });
      await prisma.document.delete({ where: { id: documentId } });
    }
    await prisma.embeddingModel.deleteMany({
      where: { id: { in: [...modelIds] }, embeddings: { none: {} } },
    });
    await prisma?.$disconnect();
  });

  async function seed() {
    const documentId = randomUUID();
    documentIds.push(documentId);
    await prisma.document.create({
      data: {
        id: documentId, title: "Busca semantic integration", originalFilename: "fixture.pdf",
        storageKey: `search/${documentId}.pdf`, sha256: "e".repeat(64), sizeBytes: 100n,
      },
    });
    const extraction = await prisma.extractionRun.create({
      data: {
        documentId, status: "READY", extractorName: "test", extractorVersion: "1",
        pages: { create: [
          { number: 1, content: "Texto seme" },
          { number: 2, content: "lhante" },
          { number: 3, content: "Texto ortogonal" },
        ] },
      },
      include: { pages: true },
    });
    const run = await prisma.processingRun.create({
      data: {
        extractionRunId: extraction.id, status: "READY",
        chunkingStrategy: "recursive-character", strategyVersion: "1",
        chunkSize: 200, chunkOverlap: 10, chunkUnit: "CHARACTER",
      },
    });
    const chunks = await Promise.all([
      prisma.chunk.create({ data: { processingRunId: run.id, chunkIndex: 0, content: "Texto semelhante" } }),
      prisma.chunk.create({ data: { processingRunId: run.id, chunkIndex: 1, content: "Texto ortogonal" } }),
    ]);
    const page = (number: number) => extraction.pages.find((item) => item.number === number)!;
    const firstLength = page(1).content.length;
    const secondLength = page(2).content.length;
    const thirdLength = page(3).content.length;
    await prisma.chunkSpan.createMany({
      data: [
        {
          chunkId: chunks[0].id, pageId: page(1).id, spanIndex: 0,
          pageStartOffset: 0, pageEndOffset: firstLength,
          chunkStartOffset: 0, chunkEndOffset: firstLength,
        },
        {
          chunkId: chunks[0].id, pageId: page(2).id, spanIndex: 1,
          pageStartOffset: 0, pageEndOffset: secondLength,
          chunkStartOffset: firstLength, chunkEndOffset: firstLength + secondLength,
        },
        {
          chunkId: chunks[1].id, pageId: page(3).id, spanIndex: 0,
          pageStartOffset: 0, pageEndOffset: thirdLength,
          chunkStartOffset: 0, chunkEndOffset: thirdLength,
        },
      ],
    });
    return { run, chunks, documentId, extraction };
  }

  it("ordena por similaridade cosseno sem misturar outra ProcessingRun", async () => {
    const first = await seed();
    const other = await seed();
    const storage = new ChunkEmbeddingStorageService(prisma as never);
    const one = await storage.saveRun(first.run.id, model, [
      { chunkId: first.chunks[0].id, vector: vector(1, 0) },
      { chunkId: first.chunks[1].id, vector: vector(0, 1) },
    ]);
    const two = await storage.saveRun(other.run.id, model, [
      { chunkId: other.chunks[0].id, vector: vector(1, 0) },
      { chunkId: other.chunks[1].id, vector: vector(1, 1) },
    ]);
    modelIds.add(one.embeddingModelId);
    modelIds.add(two.embeddingModelId);

    const query = vi.fn().mockResolvedValue(vector(1, 0));
    const provider: EmbeddingProvider = {
      model,
      embedQuery: query,
      embedDocuments: vi.fn().mockResolvedValue([]),
    };
    const service = new SemanticSearchService(prisma as never, new EmbeddingService(provider));
    const results = await service.search(first.run.id, "Consulta exemplo", 2);
    expect(results).toHaveLength(2);
    expect(results.map((hit) => hit.chunkId)).toEqual([
      first.chunks[0].id, first.chunks[1].id,
    ]);
    expect(results[0].score).toBeCloseTo(1);
    expect(results[1].score).toBeCloseTo(0);
    expect(results.every((hit) => !other.chunks.some((c) => c.id === hit.chunkId))).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
    expect(results[0].document).toEqual({
      id: first.documentId,
      title: "Busca semantic integration",
      originalFilename: "fixture.pdf",
      sourceUrl: null,
    });
    expect(results[0].sources.map((source) => source.pageNumber)).toEqual([1, 2]);
    expect(results[0].sources.map((source) => source.excerpt).join(""))
      .toBe(first.chunks[0].content);
    expect(results[0].sources[0].pageEndOffset).toBe("Texto seme".length);
    expect(results[0].sources[1].chunkStartOffset).toBe("Texto seme".length);
    expect(results[0].sources.every((source) => source.extractionRunId === first.extraction.id))
      .toBe(true);
    expect(results[1].sources.map((source) => source.pageNumber)).toEqual([3]);

    const onlyOne = await service.search(first.run.id, "Consulta exemplo", 1);
    expect(onlyOne).toHaveLength(1);
    expect(onlyOne[0].chunkId).toBe(first.chunks[0].id);
  });

  it("não gera embedding de consulta antes de completar a indexação", async () => {
    const { run } = await seed();
    const embedQuery = vi.fn().mockResolvedValue(vector(1, 0));
    const provider: EmbeddingProvider = {
      model,
      embedQuery,
      embedDocuments: vi.fn().mockResolvedValue([]),
    };
    const service = new SemanticSearchService(prisma as never, new EmbeddingService(provider));
    await expect(service.search(run.id, "Texto")).rejects.toThrow("completamente indexada");
    expect(embedQuery).not.toHaveBeenCalled();
  });
});
