import { afterEach, describe, expect, it, vi } from "vitest";
import { BackofficeController } from "../../src/backoffice/backoffice.controller.js";
import { BackofficeService } from "../../src/backoffice/backoffice.service.js";

const docId = "c7199762-3d11-4a34-bd05-861ab9148aee";
const extractionId = "8e0ee3ab-ecf3-402a-a5fe-429cfef13829";
const runId = "be51f5fb-d09e-40fb-afdb-265f81b44ba5";
const createdAt = new Date("2026-11-22T15:00:00Z");

afterEach(() => vi.unstubAllEnvs());

function mockDb() {
  const prisma = {
    document: {
      findUnique: vi.fn().mockResolvedValue({
        id: docId, title: "Deliberação 522", originalFilename: "ufrrj_deliberacao_522_2025.pdf",
        sourceUrl: null, sha256: "a".repeat(64), sizeBytes: BigInt(180),
        createdAt, activeProcessingRunId: null,
        extractions: [{
          id: extractionId, status: "READY", extractorName: "pdfjs", extractorVersion: "6",
          createdAt, startedAt: createdAt, finishedAt: createdAt, errorMessage: null,
          _count: { pages: 3 }, processingRuns: [{
            id: runId, status: "READY", chunkingStrategy: "recursive-character", strategyVersion: "1",
            chunkSize: 500, chunkOverlap: 100, chunkUnit: "CHARACTER",
            createdAt, startedAt: createdAt, finishedAt: createdAt, errorMessage: null,
            _count: { chunks: 12 },
          }],
        }],
      }),
    },
    embeddingModel: { findUnique: vi.fn().mockResolvedValue({ id: "model-id" }) },
    chunkEmbedding: { count: vi.fn().mockResolvedValue(12) },
    extractionRun: { findFirst: vi.fn().mockResolvedValue({ id: extractionId }) },
    page: {
      count: vi.fn().mockResolvedValue(11),
      findMany: vi.fn().mockResolvedValue([{ id: "page-11", number: 11, content: "Texto", contentHash: "hash" }]),
    },
    processingRun: { findFirst: vi.fn().mockResolvedValue({ id: runId }) },
    chunk: {
      count: vi.fn().mockResolvedValue(12),
      findMany: vi.fn().mockResolvedValue([{
        id: "chunk-11", chunkIndex: 10, content: "Exemplo de trecho",
        embeddings: [{ id: "embedding-11" }],
        spans: [{
          spanIndex: 0, pageStartOffset: 4, pageEndOffset: 20,
          chunkStartOffset: 0, chunkEndOffset: 16,
          page: { id: "page-11", number: 2 },
        }],
      }]),
    },
  };
  return { prisma, service: new BackofficeService(prisma as never, { getJob: vi.fn() } as never) };
}

describe("Backoffice inspection (somente leitura)", () => {
  it("retorna metadados e versões com contagem de embeddings, sem vetores", async () => {
    const { service, prisma } = mockDb();
    const result = await service.documentDetails(docId);
    expect(result).toMatchObject({
      id: docId, sizeBytes: "180", truncatedExtractionHistory: false,
      extractions: [{ pageCount: 3, processings: [{ id: runId, chunkCount: 12, embeddingsStored: 12 }] }],
    });
    expect(prisma.chunkEmbedding.count).toHaveBeenCalledOnce();
  });

  it("limita páginas a dez por solicitação e vincula a extração ao documento", async () => {
    const { service, prisma } = mockDb();
    expect(await service.documentPages(docId, extractionId, 2)).toMatchObject({
      page: 2, pageSize: 10, total: 11, items: [{ number: 11, content: "Texto" }],
    });
    expect(prisma.extractionRun.findFirst).toHaveBeenCalledWith({
      where: { id: extractionId, documentId: docId }, select: { id: true },
    });
    expect(prisma.page.findMany).toHaveBeenCalledWith(expect.objectContaining({
      skip: 10, take: 10, orderBy: { number: "asc" },
    }));
  });

  it("expõe origem e offsets do chunk, sem devolver vetor de embedding", async () => {
    const { service, prisma } = mockDb();
    const result = await service.documentChunks(docId, runId, 2);
    expect(result).toMatchObject({
      page: 2, pageSize: 10, total: 12,
      items: [{ chunkIndex: 10, indexed: true, sources: [{
        pageNumber: 2, pageStartOffset: 4, pageEndOffset: 20,
        chunkStartOffset: 0, chunkEndOffset: 16,
      }] }],
    });
    expect(JSON.stringify(result)).not.toContain("embedding-11");
    expect(prisma.processingRun.findFirst).toHaveBeenCalledWith({
      where: { id: runId, extractionRun: { documentId: docId } }, select: { id: true },
    });
  });

  it("nega inspeção desabilitada e rejeita paginação inválida", () => {
    const { service } = mockDb();
    const controller = new BackofficeController(service);
    vi.stubEnv("BACKOFFICE_ENABLED", "false");
    expect(() => controller.documentDetails(docId)).toThrow("desabilitado");
    vi.stubEnv("BACKOFFICE_ENABLED", "true");
    expect(() => controller.documentPages(docId, extractionId, "0")).toThrow("inteiro positivo");
    expect(() => controller.documentChunks(docId, runId, "10001")).toThrow("fora do intervalo");
  });
});
