import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client.js";
import {
  ChunkEmbeddingStorageService,
} from "../../src/embeddings/chunk-embedding-storage.service.js";
import type { EmbeddingModelDescriptor } from "../../src/embeddings/embedding-provider.js";

describe("ChunkEmbeddingStorageService — pgvector", () => {
  let prisma: PrismaClient;
  const documentIds: string[] = [];
  const modelIds = new Set<string>();

  const model: EmbeddingModelDescriptor = {
    provider: "fixture-integration",
    modelName: "storage-1536",
    dimensions: 1536,
  };

  const vector = (value: number) => Array.from({ length: 1536 }, () => value);

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL obrigatório para testes de integração.");
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    });
    await prisma.$connect();
  });

  afterAll(async () => {
    for (const documentId of documentIds) {
      const extractions = await prisma.extractionRun.findMany({
        where: { documentId }, select: { id: true },
      });
      const extractionIds = extractions.map((run) => run.id);
      const processingRuns = await prisma.processingRun.findMany({
        where: { extractionRunId: { in: extractionIds } }, select: { id: true },
      });
      const runIds = processingRuns.map((run) => run.id);
      const chunks = await prisma.chunk.findMany({
        where: { processingRunId: { in: runIds } }, select: { id: true },
      });
      const chunkIds = chunks.map((chunk) => chunk.id);
      await prisma.chunkEmbedding.deleteMany({ where: { chunkId: { in: chunkIds } } });
      await prisma.chunkSpan.deleteMany({ where: { chunkId: { in: chunkIds } } });
      await prisma.chunk.deleteMany({ where: { processingRunId: { in: runIds } } });
      await prisma.processingRun.deleteMany({ where: { id: { in: runIds } } });
      await prisma.page.deleteMany({ where: { extractionRunId: { in: extractionIds } } });
      await prisma.extractionRun.deleteMany({ where: { documentId } });
      await prisma.document.delete({ where: { id: documentId } });
    }
    await prisma.embeddingModel.deleteMany({ where: { id: { in: [...modelIds] } } });
    await prisma?.$disconnect();
  });

  async function seed(status: "READY" | "QUEUED" = "READY") {
    const documentId = randomUUID();
    documentIds.push(documentId);
    await prisma.document.create({
      data: {
        id: documentId,
        title: "Teste pgvector",
        originalFilename: "fixture.pdf",
        storageKey: `integration/${documentId}.pdf`,
        sha256: "d".repeat(64), sizeBytes: 100n,
      },
    });
    const extraction = await prisma.extractionRun.create({
      data: {
        documentId, status: "READY",
        extractorName: "fixture", extractorVersion: "1",
      },
    });
    const run = await prisma.processingRun.create({
      data: {
        extractionRunId: extraction.id, status,
        chunkingStrategy: "recursive-character", strategyVersion: "1",
        chunkSize: 200, chunkOverlap: 20, chunkUnit: "CHARACTER",
      },
    });
    const chunks = await Promise.all([
      prisma.chunk.create({ data: { processingRunId: run.id, chunkIndex: 0, content: "Texto A" } }),
      prisma.chunk.create({ data: { processingRunId: run.id, chunkIndex: 1, content: "Texto B" } }),
    ]);
    return { run, chunks, documentId };
  }

  it("persiste todos os vetores 1536D e registra identidade/configuração do modelo", async () => {
    const { run, chunks, documentId } = await seed();
    const service = new ChunkEmbeddingStorageService(prisma as never);
    const result = await service.saveRun(run.id, model, [
      { chunkId: chunks[0].id, vector: vector(0.25) },
      { chunkId: chunks[1].id, vector: vector(-0.5) },
    ]);
    modelIds.add(result.embeddingModelId);

    expect(result.storedCount).toBe(2);
    expect(result.configHash).toMatch(/^[0-9a-f]{64}$/);
    const persistedModel = await prisma.embeddingModel.findUniqueOrThrow({
      where: { id: result.embeddingModelId },
    });
    expect(persistedModel.provider).toBe(model.provider);
    expect(persistedModel.modelName).toBe(model.modelName);
    expect(persistedModel.dimensions).toBe(1536);
    expect(persistedModel.configHash).toBe(result.configHash);

    const rows = await prisma.$queryRaw<Array<{ chunkId: string; literal: string }>>`
      SELECT chunk_id::text AS "chunkId", embedding::text AS literal
      FROM chunk_embeddings
      WHERE embedding_model_id = ${result.embeddingModelId}::uuid
    `;
    expect(rows).toHaveLength(2);
    const restored = new Map(rows.map((row) => [row.chunkId, JSON.parse(row.literal) as number[]]));
    expect(restored.get(chunks[0].id)).toHaveLength(1536);
    expect(restored.get(chunks[0].id)?.[0]).toBeCloseTo(0.25);
    expect(restored.get(chunks[1].id)?.[0]).toBeCloseTo(-0.5);
    expect((await prisma.document.findUniqueOrThrow({ where: { id: documentId } })).activeProcessingRunId)
      .toBeNull();
  });

  it("rejeita lotes parciais, valores inválidos e execuções ainda não READY sem escrever vetores", async () => {
    const { run, chunks } = await seed();
    const other = await seed("QUEUED");
    const service = new ChunkEmbeddingStorageService(prisma as never);

    await expect(service.saveRun(run.id, model, [
      { chunkId: chunks[0].id, vector: vector(0.1) },
    ])).rejects.toThrow("todos os chunks");

    await expect(service.saveRun(run.id, model, [
      { chunkId: chunks[0].id, vector: vector(0.1) },
      { chunkId: chunks[0].id, vector: vector(0.2) },
    ])).rejects.toThrow("únicos");

    await expect(service.saveRun(run.id, model, [
      { chunkId: chunks[0].id, vector: vector(0.1) },
      { chunkId: chunks[1].id, vector: [0.1, 0.2] },
    ])).rejects.toThrow("1536");

    await expect(service.saveRun(run.id, model, [
      { chunkId: chunks[0].id, vector: vector(0.1) },
      { chunkId: chunks[1].id, vector: vector(Number.POSITIVE_INFINITY) },
    ])).rejects.toThrow("1536");

    await expect(service.saveRun(run.id, model, [
      { chunkId: chunks[0].id, vector: vector(0.1) },
      { chunkId: other.chunks[0].id, vector: vector(0.1) },
    ])).rejects.toThrow("todos os chunks");

    await expect(service.saveRun(other.run.id, model, [
      { chunkId: other.chunks[0].id, vector: vector(0.1) },
      { chunkId: other.chunks[1].id, vector: vector(0.1) },
    ])).rejects.toThrow("READY");

    expect(await prisma.chunkEmbedding.count({
      where: { chunkId: { in: chunks.map((chunk) => chunk.id) } },
    })).toBe(0);
  });

  it("impede sobrescrita do mesmo modelo mas permite versão independente para outro modelo", async () => {
    const { run, chunks } = await seed();
    const service = new ChunkEmbeddingStorageService(prisma as never);
    const batch = [
      { chunkId: chunks[0].id, vector: vector(0.125) },
      { chunkId: chunks[1].id, vector: vector(0.5) },
    ];
    const first = await service.saveRun(run.id, model, batch);
    modelIds.add(first.embeddingModelId);

    await expect(service.saveRun(run.id, model, batch)).rejects.toThrow("não sobrescrever");

    const otherModel = { ...model, modelName: "storage-1536-other" };
    const second = await service.saveRun(run.id, otherModel, batch);
    modelIds.add(second.embeddingModelId);
    expect(second.embeddingModelId).not.toBe(first.embeddingModelId);
    expect(second.configHash).not.toBe(first.configHash);
    expect(await prisma.chunkEmbedding.count({
      where: { chunkId: { in: chunks.map((chunk) => chunk.id) } },
    })).toBe(4);

    await expect(service.saveRun(run.id, { ...model, dimensions: 768 }, batch))
      .rejects.toThrow("1536");
  });
});
