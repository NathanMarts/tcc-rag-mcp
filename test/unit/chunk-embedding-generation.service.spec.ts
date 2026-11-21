import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ChunkEmbeddingGenerationService } from "../../src/embeddings/chunk-embedding-generation.service.js";
import { EmbeddingService } from "../../src/embeddings/embedding.service.js";
import { embeddingModelIdentity } from "../../src/embeddings/embedding-model-identity.js";
import type { EmbeddingProvider } from "../../src/embeddings/embedding-provider.js";

const processingRunId = randomUUID();
const model = { provider: "openai", modelName: "text-embedding-3-small", dimensions: 1536 };

function fixture(count = 2) {
  const chunks = Array.from({ length: count }, (_, index) => ({
    id: randomUUID(), content: `Conteúdo público do chunk ${index}`,
  }));
  const fake = {
    processingRun: { findUnique: vi.fn().mockResolvedValue({ status: "READY" }) },
    chunk: { findMany: vi.fn().mockResolvedValue(chunks) },
    embeddingModel: { findUnique: vi.fn().mockResolvedValue(null) },
    chunkEmbedding: { count: vi.fn().mockResolvedValue(0) },
  };
  const embedDocuments = vi.fn(async (texts: readonly string[]) =>
    texts.map(() => Array.from({ length: 1536 }, () => 0.125)));
  const provider: EmbeddingProvider = {
    model,
    embedDocuments,
    embedQuery: vi.fn(async () => Array.from({ length: 1536 }, () => 0.125)),
  };
  const embeddings = new EmbeddingService(provider);
  const saveRun = vi.fn().mockResolvedValue({
    processingRunId, embeddingModelId: "model-1",
    configHash: embeddingModelIdentity(model).configHash,
    storedCount: count,
  });
  const service = new ChunkEmbeddingGenerationService(fake as never, embeddings, { saveRun } as never);
  return { service, fake, chunks, embedDocuments, saveRun };
}

describe("ChunkEmbeddingGenerationService — orquestração", () => {
  it("carrega os chunks persistidos na ordem e grava os vetores associados", async () => {
    const { service, fake, chunks, embedDocuments, saveRun } = fixture(3);
    const result = await service.generate(processingRunId);

    expect(fake.chunk.findMany).toHaveBeenCalledWith({
      where: { processingRunId },
      orderBy: { chunkIndex: "asc" },
      select: { id: true, content: true },
    });
    expect(embedDocuments).toHaveBeenCalledWith(chunks.map((chunk) => chunk.content));
    expect(saveRun).toHaveBeenCalledOnce();
    const [id, selectedModel, entries] = saveRun.mock.calls[0];
    expect(id).toBe(processingRunId);
    expect(selectedModel).toBe(model);
    expect(entries.map((entry: { chunkId: string }) => entry.chunkId))
      .toEqual(chunks.map((chunk) => chunk.id));
    expect(entries.every((entry: { vector: number[] }) => entry.vector.length === 1536)).toBe(true);
    expect(result.reused).toBe(false);
  });

  it("divide 205 chunks em lotes de 100, 100 e 5", async () => {
    const { service, embedDocuments, saveRun } = fixture(205);
    await service.generate(processingRunId);
    expect(embedDocuments).toHaveBeenCalledTimes(3);
    expect(embedDocuments.mock.calls.map((call) => call[0].length)).toEqual([100, 100, 5]);
    expect(saveRun.mock.calls[0][2]).toHaveLength(205);
  });

  it("reutiliza a indexação completa, sem chamar o provedor ou a persistência", async () => {
    const { service, fake, embedDocuments, saveRun } = fixture(2);
    fake.embeddingModel.findUnique.mockResolvedValue({ id: "saved-model-id" });
    fake.chunkEmbedding.count.mockResolvedValue(2);
    const result = await service.generate(processingRunId);
    expect(result).toEqual({
      processingRunId,
      embeddingModelId: "saved-model-id",
      configHash: embeddingModelIdentity(model).configHash,
      storedCount: 2,
      reused: true,
    });
    expect(embedDocuments).not.toHaveBeenCalled();
    expect(saveRun).not.toHaveBeenCalled();
  });

  it("não prossegue com índice parcial previamente persistido", async () => {
    const { service, fake, embedDocuments, saveRun } = fixture(2);
    fake.embeddingModel.findUnique.mockResolvedValue({ id: "saved-model-id" });
    fake.chunkEmbedding.count.mockResolvedValue(1);
    await expect(service.generate(processingRunId)).rejects.toThrow("parcial");
    expect(embedDocuments).not.toHaveBeenCalled();
    expect(saveRun).not.toHaveBeenCalled();
  });

  it("não indexa run inexistente, incompleto ou sem conteúdo", async () => {
    const missing = fixture();
    missing.fake.processingRun.findUnique.mockResolvedValue(null);
    await expect(missing.service.generate(processingRunId)).rejects.toThrow("não encontrada");
    expect(missing.embedDocuments).not.toHaveBeenCalled();

    const queued = fixture();
    queued.fake.processingRun.findUnique.mockResolvedValue({ status: "PROCESSING" });
    await expect(queued.service.generate(processingRunId)).rejects.toThrow("READY");
    expect(queued.embedDocuments).not.toHaveBeenCalled();

    const empty = fixture();
    empty.fake.chunk.findMany.mockResolvedValue([]);
    await expect(empty.service.generate(processingRunId)).rejects.toThrow("não vazios");
    expect(empty.embedDocuments).not.toHaveBeenCalled();
  });

  it("não persiste vetores se o provedor responder dimensões incorretas", async () => {
    const { service, embedDocuments, saveRun } = fixture();
    embedDocuments.mockResolvedValueOnce([[0.1], [0.2]]);
    await expect(service.generate(processingRunId)).rejects.toThrow("1536 dimensões");
    expect(saveRun).not.toHaveBeenCalled();
  });

  it("não persiste lote parcial se uma chamada posterior falhar", async () => {
    const { service, embedDocuments, saveRun } = fixture(101);
    embedDocuments
      .mockResolvedValueOnce(Array.from({ length: 100 }, () => Array.from({ length: 1536 }, () => 0.125)))
      .mockRejectedValueOnce(new Error("HTTP 429"));
    await expect(service.generate(processingRunId)).rejects.toThrow("HTTP 429");
    expect(embedDocuments).toHaveBeenCalledTimes(2);
    expect(saveRun).not.toHaveBeenCalled();
  });
});
