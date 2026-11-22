import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client.js";
import { ChunkEmbeddingStorageService } from "../../src/embeddings/chunk-embedding-storage.service.js";
import { EmbeddingService } from "../../src/embeddings/embedding.service.js";
import type { EmbeddingProvider } from "../../src/embeddings/embedding-provider.js";
import { CorpusSearchService } from "../../src/search/corpus-search.service.js";

const model = { provider: "fixture-global", modelName: "corpus-1536", dimensions: 1536 };
const vector = (x: number, y: number) =>
  Array.from({ length: 1536 }, (_, i) => i === 0 ? x : i === 1 ? y : 0);

describe("CorpusSearchService — PostgreSQL e pgvector reais", () => {
  let prisma: PrismaClient;
  let storage: ChunkEmbeddingStorageService;
  const documentIds: string[] = [];
  const modelIds = new Set<string>();

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL obrigatório para integração.");
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
    await prisma.$connect();
    storage = new ChunkEmbeddingStorageService(prisma as never);
  });

  afterAll(async () => {
    if (!prisma) return;
    for (const documentId of documentIds) {
      await prisma.document.update({ where: { id: documentId }, data: { activeProcessingRunId: null } });
      const extractions = await prisma.extractionRun.findMany({
        where: { documentId }, select: { id: true },
      });
      const extractionIds = extractions.map((e) => e.id);
      const runs = await prisma.processingRun.findMany({
        where: { extractionRunId: { in: extractionIds } }, select: { id: true },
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
    await prisma.$disconnect();
  }, 30000);

  async function createDocument(title: string) {
    const id = randomUUID();
    documentIds.push(id);
    await prisma.document.create({
      data: {
        id, title, originalFilename: `${title}.pdf`,
        storageKey: `corpus-test/${id}.pdf`,
        sha256: "a".repeat(64), sizeBytes: 100n,
      },
    });
    return id;
  }

  async function createVersion(documentId: string, content: string,
    point: readonly [number, number], indexed = true,
    embeddingModel = model) {
    const extraction = await prisma.extractionRun.create({
      data: {
        documentId, status: "READY", extractorName: "fixture",
        extractorVersion: "1",
        pages: { create: [{ number: 1, content }] },
      },
      include: { pages: true },
    });
    const run = await prisma.processingRun.create({
      data: {
        extractionRunId: extraction.id, status: "READY",
        chunkingStrategy: "recursive-character", strategyVersion: "1",
        chunkSize: 500, chunkOverlap: 20, chunkUnit: "CHARACTER",
      },
    });
    const chunk = await prisma.chunk.create({
      data: { processingRunId: run.id, chunkIndex: 0, content },
    });
    await prisma.chunkSpan.create({
      data: {
        chunkId: chunk.id, pageId: extraction.pages[0].id,
        spanIndex: 0, pageStartOffset: 0, pageEndOffset: content.length,
        chunkStartOffset: 0, chunkEndOffset: content.length,
      },
    });
    if (indexed) {
      const result = await storage.saveRun(run.id, embeddingModel, [
        { chunkId: chunk.id, vector: vector(...point) },
      ]);
      modelIds.add(result.embeddingModelId);
    }
    return { run, chunk, extraction };
  }

  function service() {
    const embedQuery = vi.fn().mockResolvedValue(vector(1, 0));
    const provider: EmbeddingProvider = {
      model, embedQuery, embedDocuments: vi.fn().mockResolvedValue([]),
    };
    return {
      search: new CorpusSearchService(prisma as never, new EmbeddingService(provider)),
      embedQuery,
    };
  }

  it("ranqueia globalmente entre 2 documentos ativos e exclui versão antiga e documento não publicado", async () => {
    const firstId = await createDocument("primeiro");
    const old = await createVersion(firstId, "Texto antigo", [1, 0]);
    const current = await createVersion(firstId, "Texto atual", [0.6, 0.8]);
    await prisma.document.update({
      where: { id: firstId }, data: { activeProcessingRunId: current.run.id },
    });

    const secondId = await createDocument("segundo");
    const second = await createVersion(secondId, "Documento relevante", [0.8, 0.6]);
    await prisma.document.update({
      where: { id: secondId }, data: { activeProcessingRunId: second.run.id },
    });

    const hiddenId = await createDocument("nao-publicado");
    const hidden = await createVersion(hiddenId, "Não deve aparecer", [1, 0]);

    const { search, embedQuery } = service();
    // The free MCP inventory must agree with the semantic search's eligibility
    // and never expose older, unpublished or incompletely indexed versions.
    const inventory = await search.listActiveDocuments();
    expect(inventory.total).toBe(2);
    expect(inventory.truncated).toBe(false);
    expect(inventory.documents.map((item) => item.originalFilename).sort())
      .toEqual(["primeiro.pdf", "segundo.pdf"]);
    expect(inventory.documents.map((item) => item.pageCount)).toEqual([1, 1]);
    expect(embedQuery).not.toHaveBeenCalled();

    const result = await search.search("Qual é o texto?", 2);
    expect(result.searchedDocuments).toBe(2);
    expect(result.results).toHaveLength(2);
    expect(result.results.map((hit) => hit.chunkId)).toEqual([second.chunk.id, current.chunk.id]);
    expect(result.results.every((hit) => ![old.chunk.id, hidden.chunk.id].includes(hit.chunkId)))
      .toBe(true);
    expect(result.results[0].score).toBeCloseTo(0.8, 5);
    expect(result.results[1].score).toBeCloseTo(0.6, 5);
    expect(result.results.map((hit) => hit.document.id)).toEqual([secondId, firstId]);
    expect(result.results.map((hit) => hit.sources[0].excerpt))
      .toEqual(["Documento relevante", "Texto atual"]);
    expect(result.results.map((hit) => hit.sources[0].pageNumber)).toEqual([1, 1]);
    expect(embedQuery).toHaveBeenCalledTimes(1);
    const onlyOne = await search.search("Texto?", 1);
    expect(onlyOne.results).toHaveLength(1);
    expect(onlyOne.results[0].chunkId).toBe(second.chunk.id);
  });

  it("exclui documentos sem embeddings completos ou com modelo incompatível sem chamar provedor", async () => {
    // Isole as publicações do teste anterior, preservando os dados até o afterAll.
    await prisma.document.updateMany({ where: { id: { in: documentIds } }, data: { activeProcessingRunId: null } });
    const unindexedId = await createDocument("nao-indexado");
    const unindexed = await createVersion(unindexedId, "Processado mas não indexado", [1, 0], false);
    await prisma.document.update({
      where: { id: unindexedId }, data: { activeProcessingRunId: unindexed.run.id },
    });
    const incompatibleId = await createDocument("outro-modelo");
    const incompatible = await createVersion(
      incompatibleId, "Indexado por modelo diferente", [1, 0], true,
      { ...model, modelName: "outro-modelo" },
    );
    await prisma.document.update({
      where: { id: incompatibleId },
      data: { activeProcessingRunId: incompatible.run.id },
    });
    const { search, embedQuery } = service();
    expect(await search.listActiveDocuments()).toEqual({
      total: 0, truncated: false, documents: [],
    });
    const result = await search.search("Há algum texto?");
    expect(result.results).toEqual([]);
    expect(result.searchedDocuments).toBe(0);
    expect(embedQuery).not.toHaveBeenCalled();
  });
});
