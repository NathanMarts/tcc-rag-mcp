import { describe, expect, it, vi } from "vitest";
import { EmbeddingService } from "../../src/embeddings/embedding.service.js";
import { V0_EMBEDDING_MODEL, type EmbeddingProvider } from "../../src/embeddings/embedding-provider.js";

function fakeProvider(dimensions = 3) {
  const embedDocuments = vi.fn(async (texts: readonly string[]) =>
    texts.map((_, index) => [index + 1, 0.25, -0.5]));
  const embedQuery = vi.fn(async (text: string) => {
    if (!text.trim()) throw new Error("Consulta vazia.");
    return [0, 0.5, -1];
  });
  const provider: EmbeddingProvider = {
    model: { provider: "fake", modelName: "fake-model", dimensions },
    embedDocuments, embedQuery,
  };
  return { provider, embedDocuments, embedQuery };
}

describe("EmbeddingProvider e EmbeddingService", () => {
  it("fixa a identidade do modelo inicial em OpenAI small / 1536", () => {
    expect(V0_EMBEDDING_MODEL).toEqual({
      provider: "openai", modelName: "text-embedding-3-small", dimensions: 1536,
    });
  });

  it("gera vetores de documentos em lote e preserva a ordem", async () => {
    const fake = fakeProvider();
    const service = new EmbeddingService(fake.provider);
    const texts = ["Primeiro chunk", "Segundo chunk"];
    expect(await service.embedDocuments(texts)).toEqual([
      [1, 0.25, -0.5], [2, 0.25, -0.5],
    ]);
    expect(fake.embedDocuments).toHaveBeenCalledWith(texts);
    expect(service.model).toBe(fake.provider.model);
  });

  it("gera um vetor de consulta usando a operação própria do provedor", async () => {
    const fake = fakeProvider();
    const service = new EmbeddingService(fake.provider);
    expect(await service.embedQuery("Onde está a resolução?")).toEqual([0, 0.5, -1]);
    expect(fake.embedQuery).toHaveBeenCalledWith("Onde está a resolução?");
    expect(fake.embedDocuments).not.toHaveBeenCalled();
  });

  it("não envia textos vazios nem lotes vazios ao provedor", async () => {
    const fake = fakeProvider();
    const service = new EmbeddingService(fake.provider);
    await expect(service.embedDocuments([])).rejects.toThrow("lote");
    await expect(service.embedDocuments(["válido", "   "])).rejects.toThrow("Documento 1");
    await expect(service.embedQuery("  ")).rejects.toThrow("Consulta");
    expect(fake.embedDocuments).not.toHaveBeenCalled();
    expect(fake.embedQuery).not.toHaveBeenCalled();
  });

  it("rejeita respostas incompletas e vetores de dimensão errada", async () => {
    const fake = fakeProvider();
    const service = new EmbeddingService(fake.provider);
    fake.embedDocuments.mockResolvedValueOnce([[1, 2, 3]]);
    await expect(service.embedDocuments(["um", "dois"])).rejects.toThrow("quantidade");
    fake.embedQuery.mockResolvedValueOnce([1, 2]);
    await expect(service.embedQuery("consulta")).rejects.toThrow("3 dimensões");
  });

  it("rejeita NaN, Infinity e respostas não numéricas", async () => {
    const fake = fakeProvider();
    const service = new EmbeddingService(fake.provider);
    fake.embedQuery.mockResolvedValueOnce([1, Number.NaN, 3]);
    await expect(service.embedQuery("consulta")).rejects.toThrow("inválido");
    fake.embedQuery.mockResolvedValueOnce([1, Number.POSITIVE_INFINITY, 3]);
    await expect(service.embedQuery("consulta")).rejects.toThrow("inválido");
    fake.embedDocuments.mockResolvedValueOnce([[1, "errado" as unknown as number, 3]]);
    await expect(service.embedDocuments(["chunk"])).rejects.toThrow("inválido");
  });

  it("recusa configuração de modelo inválida", () => {
    const fake = fakeProvider(0);
    expect(() => new EmbeddingService(fake.provider)).toThrow("Configuração");
  });
});
