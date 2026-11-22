import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { CorpusSearchService } from "../../src/search/corpus-search.service.js";
import { EmbeddingService } from "../../src/embeddings/embedding.service.js";
import type { EmbeddingProvider } from "../../src/embeddings/embedding-provider.js";

const runA = randomUUID();
const runB = randomUUID();
const extractA = randomUUID();
const extractB = randomUUID();
const chunkA = randomUUID();
const chunkB = randomUUID();
const modelId = randomUUID();
const model = { provider: "fixture-global", modelName: "1536", dimensions: 1536 };
const vector = Array.from({ length: 1536 }, (_, i) => i === 0 ? 1 : 0);

function fixture() {
  const active = [
    { processingRunId: runA, extractionRunId: extractA, documentId: randomUUID(),
      title: "Ata", originalFilename: "ata.pdf", sourceUrl: null },
    { processingRunId: runB, extractionRunId: extractB, documentId: randomUUID(),
      title: "Regulamento", originalFilename: "regulamento.pdf", sourceUrl: null },
  ];
  const rows = [
    { chunkId: chunkB, processingRunId: runB, chunkIndex: 1, content: "Segundo texto", distance: 0.1 },
    { chunkId: chunkA, processingRunId: runA, chunkIndex: 0, content: "Primeiro texto", distance: 0.3 },
  ];
  const spans = rows.map((row) => ({
    chunkId: row.chunkId, spanIndex: 0, pageStartOffset: 0,
    pageEndOffset: row.content.length,
    chunkStartOffset: 0, chunkEndOffset: row.content.length,
    page: {
      id: randomUUID(), number: row.chunkIndex + 1, content: row.content,
      extractionRunId: row.processingRunId === runA ? extractA : extractB,
    },
  }));
  const prisma = {
    embeddingModel: { findUnique: vi.fn().mockResolvedValue({ id: modelId }) },
    $queryRaw: vi.fn().mockResolvedValueOnce(active).mockResolvedValueOnce(rows),
    chunkSpan: { findMany: vi.fn().mockResolvedValue(spans) },
  };
  const embedQuery = vi.fn().mockResolvedValue(vector);
  const provider: EmbeddingProvider = {
    model, embedQuery, embedDocuments: vi.fn().mockResolvedValue([]),
  };
  const search = new CorpusSearchService(prisma as never, new EmbeddingService(provider));
  return { search, prisma, embedQuery, active, rows, spans };
}

describe("CorpusSearchService — busca global por versões ativas", () => {
  it("ranqueia chunks de documentos diferentes uma única vez e preserva suas fontes", async () => {
    const { search, prisma, embedQuery, active } = fixture();
    const answer = await search.search("Como foi a votação?", 2);
    expect(answer.query).toBe("Como foi a votação?");
    expect(answer.searchedDocuments).toBe(2);
    expect(answer.results.map((item) => item.chunkId)).toEqual([chunkB, chunkA]);
    expect(answer.results.map((item) => item.score)).toEqual([0.9, 0.7]);
    expect(answer.results.map((item) => item.document.originalFilename))
      .toEqual(["regulamento.pdf", "ata.pdf"]);
    expect(answer.results.map((item) => item.sources[0].excerpt))
      .toEqual(["Segundo texto", "Primeiro texto"]);
    expect(answer.results.map((item) => item.sources[0].extractionRunId))
      .toEqual([extractB, extractA]);
    expect(answer.results[0].document.id).toBe(active[1].documentId);
    expect(embedQuery).toHaveBeenCalledOnce();
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(prisma.chunkSpan.findMany).toHaveBeenCalledOnce();
  });

  it("descobre versões ativas elegíveis sem embedding nem ranking de chunks", async () => {
    const { search, prisma, embedQuery, active } = fixture();
    const response = await search.listActiveDocuments();
    expect(response).toEqual({
      total: 2,
      truncated: false,
      documents: active.map((doc) => ({
        documentId: doc.documentId,
        title: doc.title,
        originalFilename: doc.originalFilename,
        sourceUrl: doc.sourceUrl,
        pageCount: undefined,
      })),
    });
    expect(embedQuery).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.chunkSpan.findMany).not.toHaveBeenCalled();
  });

  it("lista vazia não faz consultas pagas quando modelo não está indexado", async () => {
    const { search, prisma, embedQuery } = fixture();
    prisma.embeddingModel.findUnique.mockResolvedValueOnce(null);
    expect(await search.listActiveDocuments()).toEqual({
      total: 0, truncated: false, documents: [],
    });
    expect(embedQuery).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("não cobra embedding quando não há versões ativas elegíveis", async () => {
    const { search, prisma, embedQuery } = fixture();
    prisma.$queryRaw.mockReset().mockResolvedValueOnce([]);
    expect(await search.search("texto")).toEqual({
      query: "texto", searchedDocuments: 0, results: [],
    });
    expect(embedQuery).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it("não cobra embedding quando modelo de índice não existe", async () => {
    const { search, prisma, embedQuery } = fixture();
    prisma.embeddingModel.findUnique.mockResolvedValueOnce(null);
    expect((await search.search("texto")).searchedDocuments).toBe(0);
    expect(embedQuery).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("rejeita pergunta e limite inválidos antes de acessar o banco", async () => {
    const { search, prisma, embedQuery } = fixture();
    for (const query of ["", "   ", "x".repeat(2001)]) {
      await expect(search.search(query)).rejects.toThrow("consulta");
    }
    for (const limit of [0, 21, 2.2, NaN]) {
      await expect(search.search("texto", limit)).rejects.toThrow("limite");
    }
    expect(prisma.embeddingModel.findUnique).not.toHaveBeenCalled();
    expect(embedQuery).not.toHaveBeenCalled();
  });

  it("rejeita embedding nulo ou fora da faixa float32 antes do ranking", async () => {
    const { search, prisma, embedQuery } = fixture();
    embedQuery.mockResolvedValueOnce(Array.from({ length: 1536 }, () => 0));
    await expect(search.search("texto")).rejects.toThrow("distância cosseno");
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it("interrompe resposta caso fonte seja inexistente ou de extração diferente", async () => {
    const missing = fixture();
    missing.prisma.chunkSpan.findMany.mockResolvedValueOnce([]);
    await expect(missing.search.search("texto")).rejects.toThrow("Rastreabilidade");

    const inconsistent = fixture();
    const corrupted = inconsistent.spans.map((span) => ({
      ...span, page: { ...span.page, extractionRunId: randomUUID() },
    }));
    inconsistent.prisma.chunkSpan.findMany.mockResolvedValueOnce(corrupted);
    await expect(inconsistent.search.search("texto")).rejects.toThrow("Rastreabilidade");
  });

  it("recusa chunk com ProcessingRun fora do conjunto ativo fixado", async () => {
    const { search, prisma } = fixture();
    prisma.$queryRaw.mockReset()
      .mockResolvedValueOnce([{ processingRunId: runA, extractionRunId: extractA,
        documentId: randomUUID(), title: "Ata", originalFilename: "ata.pdf", sourceUrl: null }])
      .mockResolvedValueOnce([{ chunkId: chunkB, processingRunId: runB, chunkIndex: 1,
        content: "Segundo texto", distance: 0.1 }]);
    await expect(search.search("texto")).rejects.toThrow("não selecionada");
  });
});
