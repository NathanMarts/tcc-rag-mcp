import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { SemanticSearchService, validateSourceSpans } from "../../src/search/semantic-search.service.js";
import { EmbeddingService } from "../../src/embeddings/embedding.service.js";
import type { EmbeddingProvider } from "../../src/embeddings/embedding-provider.js";

const processingRunId = randomUUID();
const embeddingModelId = randomUUID();
const model = { provider: "fake", modelName: "search-fixture", dimensions: 1536 };
const queryVector = Array.from({ length: 1536 }, (_, i) => i === 0 ? 1 : 0);
const extractionRunId = randomUUID();
const document = {
  id: randomUUID(),
  title: "Regulamento de testes",
  originalFilename: "regulamento.pdf",
  sourceUrl: "https://example.org/public/regulamento.pdf",
};


function fixture() {
  const rows = [
    { chunkId: randomUUID(), chunkIndex: 1, content: "Resultado A", distance: 0.1 },
    { chunkId: randomUUID(), chunkIndex: 0, content: "Resultado B", distance: 0.8 },
  ];
  const provenance = rows.map((row) => ({
    chunkId: row.chunkId,
    spanIndex: 0,
    pageStartOffset: 0,
    pageEndOffset: row.content.length,
    chunkStartOffset: 0,
    chunkEndOffset: row.content.length,
    page: { id: randomUUID(), number: row.chunkIndex + 1, content: row.content, extractionRunId },
  }));
  const prisma = {
    processingRun: { findUnique: vi.fn().mockResolvedValue({
      status: "READY", extractionRunId, extractionRun: { document },
    }) },
    embeddingModel: { findUnique: vi.fn().mockResolvedValue({ id: embeddingModelId }) },
    chunk: { count: vi.fn().mockResolvedValue(2) },
    chunkEmbedding: { count: vi.fn().mockResolvedValue(2) },
    chunkSpan: { findMany: vi.fn().mockResolvedValue(provenance) },
    $queryRaw: vi.fn().mockResolvedValue(rows),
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
    expect(hits.map((hit) => hit.sources[0].excerpt))
      .toEqual(["Resultado A", "Resultado B"]);
    expect(hits.map((hit) => hit.sources[0].pageNumber)).toEqual([2, 1]);
    expect(hits.every((hit) => hit.document.id === document.id)).toBe(true);
    expect(prisma.chunkSpan.findMany).toHaveBeenCalledTimes(1);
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
  it("reconstrói chunk multipágina com offsets UTF-16, inclusive emojis", () => {
    const chunkContent = "A😀B"; // UTF-16: A=1, emoji=2, B=1.
    const references = validateSourceSpans(chunkContent, extractionRunId, [
      {
        chunkId: randomUUID(), spanIndex: 0,
        pageStartOffset: 0, pageEndOffset: 3,
        chunkStartOffset: 0, chunkEndOffset: 3,
        page: { id: randomUUID(), number: 1, content: "A😀", extractionRunId },
      },
      {
        chunkId: randomUUID(), spanIndex: 1,
        pageStartOffset: 0, pageEndOffset: 1,
        chunkStartOffset: 3, chunkEndOffset: 4,
        page: { id: randomUUID(), number: 2, content: "B", extractionRunId },
      },
    ]);
    expect(references.map((ref) => ref.pageNumber)).toEqual([1, 2]);
    expect(references.map((ref) => ref.excerpt).join("")).toBe(chunkContent);
    expect(references[0]).toEqual(expect.objectContaining({
      pageStartOffset: 0, pageEndOffset: 3,
      chunkStartOffset: 0, chunkEndOffset: 3,
    }));
    expect(references[1]).toEqual(expect.objectContaining({
      pageStartOffset: 0, pageEndOffset: 1,
      chunkStartOffset: 3, chunkEndOffset: 4,
    }));
  });

  it("rejeita página falsa, offsets inconsistentes e chunk sem proveniência", async () => {
    const { service, prisma } = fixture();
    const all = await prisma.chunkSpan.findMany();
    prisma.chunkSpan.findMany.mockResolvedValueOnce([]);
    await expect(service.search(processingRunId, "texto")).rejects.toThrow("Rastreabilidade");

    const corrupted = {
      ...all[0],
      page: { ...all[0].page, content: "conteúdo adulterado" },
    };
    prisma.chunkSpan.findMany.mockResolvedValueOnce([corrupted, all[1]]);
    await expect(service.search(processingRunId, "texto")).rejects.toThrow("Rastreabilidade");

    const wrongExtraction = {
      ...all[0],
      page: { ...all[0].page, extractionRunId: randomUUID() },
    };
    prisma.chunkSpan.findMany.mockResolvedValueOnce([wrongExtraction, all[1]]);
    await expect(service.search(processingRunId, "texto")).rejects.toThrow("Rastreabilidade");
  });

});
