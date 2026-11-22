import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client.js";
import { ChunkEmbeddingStorageService } from "../../src/embeddings/chunk-embedding-storage.service.js";
import { DocumentActivationService } from "../../src/documents/document-activation.service.js";
import { V0_EMBEDDING_MODEL } from "../../src/embeddings/embedding-provider.js";

const vector = (value: number) => Array.from({ length: 1536 }, (_, index) => index === 0 ? value : 0);

describe("TCC-32 — ativação transacional de versões, PostgreSQL", () => {
  let prisma: PrismaClient;
  let service: DocumentActivationService;
  let storage: ChunkEmbeddingStorageService;
  const documents: string[] = [];
  const modelIds = new Set<string>();

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL obrigatório para teste de integração.");
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
    await prisma.$connect();
    service = new DocumentActivationService(prisma as never);
    storage = new ChunkEmbeddingStorageService(prisma as never);
  });

  afterAll(async () => {
    if (!prisma) return;
    for (const documentId of documents) {
      // A FK do ponteiro ativo impede deletar a versão publicada antes de desativá-la.
      await prisma.document.update({ where: { id: documentId }, data: { activeProcessingRunId: null } });
      const extractions = await prisma.extractionRun.findMany({ where: { documentId }, select: { id: true } });
      const extractionIds = extractions.map((item) => item.id);
      const runs = await prisma.processingRun.findMany({
        where: { extractionRunId: { in: extractionIds } }, select: { id: true },
      });
      const runIds = runs.map((item) => item.id);
      const chunks = await prisma.chunk.findMany({
        where: { processingRunId: { in: runIds } }, select: { id: true },
      });
      const chunkIds = chunks.map((item) => item.id);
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
    await prisma.$disconnect();
  }, 30_000);

  async function seedDocument() {
    const documentId = randomUUID();
    documents.push(documentId);
    await prisma.document.create({
      data: {
        id: documentId, title: "Documento de publicação",
        originalFilename: "versoes.pdf", storageKey: `active-test/${documentId}.pdf`,
        sha256: "f".repeat(64), sizeBytes: 50n,
      },
    });
    const extraction = await prisma.extractionRun.create({
      data: { documentId, status: "READY", extractorName: "fixture", extractorVersion: "1" },
    });
    return { documentId, extractionId: extraction.id };
  }

  async function seedRun(extractionRunId: string, status: "READY" | "PROCESSING" = "READY") {
    const run = await prisma.processingRun.create({
      data: {
        extractionRunId, status, chunkingStrategy: "recursive-character",
        strategyVersion: "1", chunkSize: 300, chunkOverlap: 30, chunkUnit: "CHARACTER",
      },
    });
    const chunks = await Promise.all([0, 1].map(async (chunkIndex) => prisma.chunk.create({
      data: { processingRunId: run.id, chunkIndex, content: `Trecho ${chunkIndex}` },
    })));
    return { run, chunks };
  }

  async function indexRun(runId: string, chunks: readonly { id: string }[],
    model = V0_EMBEDDING_MODEL) {
    const result = await storage.saveRun(runId, model, chunks.map((chunk, index) => ({
      chunkId: chunk.id, vector: vector(index + 1),
    })));
    modelIds.add(result.embeddingModelId);
    return result;
  }

  it("não ativa automaticamente; publica e desativa explicitamente a versão indexada", async () => {
    const { documentId, extractionId } = await seedDocument();
    const { run, chunks } = await seedRun(extractionId);
    await indexRun(run.id, chunks);

    expect(await service.get(documentId)).toEqual({ documentId, activeProcessingRunId: null });
    expect(await service.activate(documentId, run.id)).toEqual({
      documentId, activeProcessingRunId: run.id, chunkCount: 2, indexed: true,
    });
    expect((await prisma.document.findUniqueOrThrow({ where: { id: documentId } })).activeProcessingRunId)
      .toBe(run.id);
    expect(await service.deactivate(documentId)).toEqual({ documentId, activeProcessingRunId: null });
    expect((await prisma.document.findUniqueOrThrow({ where: { id: documentId } })).activeProcessingRunId)
      .toBeNull();
    expect(await prisma.processingRun.count({ where: { id: run.id } })).toBe(1);
  });

  it("mantém versão anterior ativa quando nova indexação falha; aceita rollback para versão antiga", async () => {
    const { documentId, extractionId } = await seedDocument();
    const original = await seedRun(extractionId);
    await indexRun(original.run.id, original.chunks);
    await service.activate(documentId, original.run.id);

    const replacement = await seedRun(extractionId);
    await expect(service.activate(documentId, replacement.run.id)).rejects.toThrow("completamente indexada");
    expect((await service.get(documentId)).activeProcessingRunId).toBe(original.run.id);

    await indexRun(replacement.run.id, replacement.chunks);
    await service.activate(documentId, replacement.run.id);
    expect((await service.get(documentId)).activeProcessingRunId).toBe(replacement.run.id);

    await service.activate(documentId, original.run.id);
    expect((await service.get(documentId)).activeProcessingRunId).toBe(original.run.id);
    expect(await prisma.processingRun.count({ where: { id: replacement.run.id } })).toBe(1);
  });

  it("rejeita ativação de versão de outro documento ou que não esteja READY", async () => {
    const first = await seedDocument();
    const second = await seedDocument();
    const foreign = await seedRun(second.extractionId);
    await indexRun(foreign.run.id, foreign.chunks);
    await expect(service.activate(first.documentId, foreign.run.id))
      .rejects.toThrow("não pertence");

    const unfinished = await seedRun(first.extractionId, "PROCESSING");
    await expect(service.activate(first.documentId, unfinished.run.id))
      .rejects.toThrow("READY");
    expect((await service.get(first.documentId)).activeProcessingRunId).toBeNull();
  });

  it("rejeita índice parcial e embeddings de modelo incompatível, preservando o ponteiro", async () => {
    const { documentId, extractionId } = await seedDocument();
    const version = await seedRun(extractionId);
    const alternateModel = { ...V0_EMBEDDING_MODEL, modelName: "other-model" };
    await indexRun(version.run.id, version.chunks, alternateModel);
    await expect(service.activate(documentId, version.run.id))
      .rejects.toThrow("completamente indexada");

    await indexRun(version.run.id, version.chunks);
    await prisma.chunkEmbedding.deleteMany({ where: { chunkId: version.chunks[0].id } });
    await expect(service.activate(documentId, version.run.id))
      .rejects.toThrow("completamente indexada");
    expect((await service.get(documentId)).activeProcessingRunId).toBeNull();
  });
});
