import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { SemanticSearchService } from "../../src/search/semantic-search.service.js";
import { EmbeddingService } from "../../src/embeddings/embedding.service.js";
import type { EmbeddingProvider } from "../../src/embeddings/embedding-provider.js";

const processingRunId = randomUUID();
const embeddingModelId = randomUUID();
const model = { provider: "fake", modelName: "search-fixture", dimensions: 1536 };
const queryVector = Array.from({ length: 1536 }, (_, i) => i === 0 ? 1 : 0);

function fixture() {
  const prisma = {
    processingRun: { findUnique: vi.fn().mockResolvedValue({ status: "READY" }) },
    embeddingModel: { findUnique: vi.fn().mockResolvedValue({ id: embeddingModelId }) },
    chunk: { count: vi.fn().mockResolvedValue(2) },
    chunkEmbedding: { count: vi.fn().mockResolvedValue(2) },
    $queryRaw: vi.fn().mockResolvedValue([
      { chunkId: randomUUID(), chunkIndex: 1, content: "Resultado A", distance: 0.1 },
      { chunkId: randomUUID(), chunkIndex: 0, content: "Resultado B", distance: 0.8 },
    ]),
  };
  const embedQuery = vi.fn().mockResolvedValue(queryVector);
  const provider: EmbeddingProvider = {
    model,
    embedQuery,
    embedDocuments: vi.fn().mockResolvedValue([]),
  };
  const service = new SemanticSearchService(prisma as never, new EmbeddingService(provider));
  return { prisma, service, embedQuery };
}

describe("SemanticSearchService — contrato e validações", () => {
  it("converte distância cosseno em similaridade e respeita a ordem do banco", async () => {
    const { service, prisma, embedQuery } = fixture();
    const hits = await service.search(processingRunId, "Onde encontro o edital?", 2);
    expect(hits).toHaveLength(2);
    expect(hits.map((hit) => hit.content)).toEqual(["Resultado A", "Resultado B"]);
    expect(hits[0].score).toBeCloseTo(0.9);
    expect(hits[1].score).toBeCloseTo(0.2);
    expect(embedQuery).toHaveBeenCalledWith("Onde encontro o edital?");
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it("rejeita identificadores, consulta e limites inválidos antes do banco", async () => {
    const { service, prisma, embedQuery } = fixture();
    await expect(service.search("invalid", "texto")).rejects.toThrow("Identificador");
    await expect(service.search(processingRunId, "   ")).rejects.toThrow("consulta");
    for (const invalid of [0, 21, 1.5, Number.NaN]) {
      await expect(service.search(processingRunId, "texto", invalid)).rejects.toThrow("limite");
    }
    expect(prisma.processingRun.findUnique).not.toHaveBeenCalled();
    expect(embedQuery).not.toHaveBeenCalled();
  });

  it("não consome tokens quando a versão está ausente, incompleta ou parcialmente indexada", async () => {
    const { service, prisma, embedQuery } = fixture();
    prisma.processingRun.findUnique.mockResolvedValueOnce(null);
    await expect(service.search(processingRunId, "texto")).rejects.toThrow("não encontrada");
    prisma.processingRun.findUnique.mockResolvedValueOnce({ status: "PROCESSING" });
    await expect(service.search(processingRunId, "texto")).rejects.toThrow("READY");

    prisma.chunkEmbedding.count.mockResolvedValueOnce(1);
    await expect(service.search(processingRunId, "texto")).rejects.toThrow("completamente indexada");

    prisma.embeddingModel.findUnique.mockResolvedValueOnce(null);
    await expect(service.search(processingRunId, "texto")).rejects.toThrow("completamente indexada");
    expect(embedQuery).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("não envia vetor de consulta nulo ou fora de float32 ao pgvector", async () => {
    const { service, prisma, embedQuery } = fixture();
    embedQuery.mockResolvedValueOnce(Array.from({ length: 1536 }, () => 0));
    await expect(service.search(processingRunId, "consulta")).rejects.toThrow("distância cosseno");
    embedQuery.mockResolvedValueOnce(Array.from({ length: 1536 }, () => 1e100));
    await expect(service.search(processingRunId, "consulta")).rejects.toThrow("distância cosseno");
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
