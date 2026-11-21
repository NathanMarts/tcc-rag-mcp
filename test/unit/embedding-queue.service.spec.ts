import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmbeddingQueueService } from "../../src/embeddings/embedding-queue.service.js";

const runId = "94ec058b-0737-4f0e-a57d-f930c6211135";

function fixture() {
  const prisma = {
    processingRun: { findUnique: vi.fn().mockResolvedValue({ status: "READY" }) },
    chunk: { count: vi.fn().mockResolvedValue(2) },
    embeddingModel: { findUnique: vi.fn().mockResolvedValue(null) },
    chunkEmbedding: { count: vi.fn().mockResolvedValue(0) },
  };
  const queue = {
    getJob: vi.fn().mockResolvedValue(null),
    add: vi.fn().mockResolvedValue({ id: runId }),
  };
  return { service: new EmbeddingQueueService(prisma as never, queue as never), prisma, queue };
}

describe("EmbeddingQueueService", () => {
  beforeEach(() => { vi.stubEnv("EMBEDDING_JOBS_ENABLED", "true"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("enfileira um único job por ProcessingRun com retries limitados", async () => {
    const { service, queue } = fixture();
    expect(await service.enqueue(runId)).toEqual({
      processingRunId: runId, jobId: runId, status: "QUEUED",
    });
    expect(queue.add).toHaveBeenCalledWith(
      "generate-embeddings",
      { processingRunId: runId },
      expect.objectContaining({ jobId: runId, attempts: 3 }),
    );
  });

  it("não aceita jobs pagos quando a opção não foi habilitada", async () => {
    vi.stubEnv("EMBEDDING_JOBS_ENABLED", "false");
    const { service, queue } = fixture();
    await expect(service.enqueue(runId)).rejects.toThrow("desabilitada");
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("reaproveita job ativo em vez de publicar outra tarefa", async () => {
    const { service, queue } = fixture();
    queue.getJob.mockResolvedValue({ getState: vi.fn().mockResolvedValue("active") });
    expect(await service.enqueue(runId)).toEqual({
      processingRunId: runId, jobId: runId, status: "active",
    });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("evita gerar novos embeddings para índice já completo", async () => {
    const { service, prisma, queue } = fixture();
    prisma.embeddingModel.findUnique.mockResolvedValue({ id: "saved-model" });
    prisma.chunkEmbedding.count.mockResolvedValue(2);
    expect(await service.enqueue(runId)).toEqual({
      processingRunId: runId, jobId: runId, status: "READY",
    });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("impede enfileirar run incompleta, inexistente ou índice parcial", async () => {
    const incomplete = fixture();
    incomplete.prisma.processingRun.findUnique.mockResolvedValue({ status: "QUEUED" });
    await expect(incomplete.service.enqueue(runId)).rejects.toThrow("READY");
    expect(incomplete.queue.add).not.toHaveBeenCalled();

    const missing = fixture();
    missing.prisma.processingRun.findUnique.mockResolvedValue(null);
    await expect(missing.service.enqueue(runId)).rejects.toThrow("não encontrada");
    expect(missing.queue.add).not.toHaveBeenCalled();

    const partial = fixture();
    partial.prisma.embeddingModel.findUnique.mockResolvedValue({ id: "saved-model" });
    partial.prisma.chunkEmbedding.count.mockResolvedValue(1);
    await expect(partial.service.enqueue(runId)).rejects.toThrow("parcialmente");
    expect(partial.queue.add).not.toHaveBeenCalled();
  });
});
