import { afterEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
import { BackofficeController } from "../../src/backoffice/backoffice.controller.js";
import { BackofficeService } from "../../src/backoffice/backoffice.service.js";

const docId = "c7199762-3d11-4a34-bd05-861ab9148aee";
const runId = "be51f5fb-d09e-40fb-afdb-265f81b44ba5";

function fixture() {
  const documents = [
    {
      id: docId,
      originalFilename: "ufrrj_deliberacao_522_2025.pdf",
      sha256: "a".repeat(64),
      createdAt: new Date("2026-11-22T18:00:00Z"),
      sizeBytes: BigInt(263811),
      activeProcessingRunId: null,
      extractions: [{
        id: "ext-1", status: "READY", errorMessage: null,
        _count: { pages: 3 },
        processingRuns: [{
          id: runId, status: "READY", errorMessage: null,
          _count: { chunks: 12 },
        }],
      }],
    },
    {
      id: "doc-2",
      originalFilename: "outro.pdf",
      sha256: "b".repeat(64),
      createdAt: new Date("2026-11-22T18:01:00Z"),
      sizeBytes: BigInt(100),
      activeProcessingRunId: null,
      extractions: [{
        id: "ext-2", status: "QUEUED", errorMessage: null,
        _count: { pages: 0 },
        processingRuns: [],
      }],
    },
  ];
  const prisma = {
    document: { findMany: vi.fn().mockResolvedValue(documents) },
    embeddingModel: { findUnique: vi.fn().mockResolvedValue({ id: "model-1" }) },
    chunkEmbedding: { count: vi.fn().mockResolvedValue(12) },
  };
  const queue = {
    getJob: vi.fn().mockResolvedValue({
      getState: vi.fn().mockResolvedValue("completed"),
      failedReason: "",
    }),
  };
  const service = new BackofficeService(prisma as never, queue as never);
  return { service, prisma, queue, documents };
}

afterEach(() => vi.unstubAllEnvs());

describe("BackofficeService", () => {
  it("monta painel de leitura com contagem de indexação real, sem criar novos jobs", async () => {
    vi.stubEnv("AUTO_PIPELINE_ON_UPLOAD", "true");
    vi.stubEnv("EMBEDDING_JOBS_ENABLED", "true");
    vi.stubEnv("AUTO_PUBLISH_DOCUMENTS", "false");
    const { service, queue } = fixture();
    const overview = await service.overview();
    expect(overview).toMatchObject({
      total: 2, indexed: 1, published: 0, pending: 1, awaiting: 0, processing: 1, failed: 0,
      capabilities: { automaticUpload: true, automaticPublication: false },
    });
    expect(overview.documents[0]).toMatchObject({
      id: docId, indexed: true, published: false, state: "INDEXED",
      extraction: { status: "READY", pageCount: 3 },
      processing: { chunkCount: 12, embeddingsStored: 12 },
    });
    expect(overview.documents[1]).toMatchObject({ state: "QUEUED", indexed: false });
    expect(queue.getJob).toHaveBeenCalledOnce();
    expect(Object.keys(queue)).not.toContain("add");
  });

  it("separa documento nunca processado dos jobs enfileirados ou ativos", async () => {
    const { service, documents, queue } = fixture();
    documents.push({ ...documents[0], id: "doc-3", extractions: [], activeProcessingRunId: null });
    const overview = await service.overview();
    expect(overview).toMatchObject({ total: 3, awaiting: 1, processing: 1, pending: 2 });
    expect(overview.documents[2]).toMatchObject({ state: "AWAITING" });
    queue.getJob.mockResolvedValue({ getState: vi.fn().mockResolvedValue("active"), failedReason: "" });
    const running = await service.overview();
    expect(running.documents[0]).toMatchObject({ state: "INDEXED" });
  });

  it("mostra falhas do BullMQ sem confundir chunk READY com índice completo", async () => {
    const { service, queue, prisma } = fixture();
    prisma.chunkEmbedding.count.mockResolvedValue(0);
    queue.getJob.mockResolvedValue({
      getState: vi.fn().mockResolvedValue("failed"),
      failedReason: "cota OpenAI excedida",
    });
    const overview = await service.overview();
    expect(overview.failed).toBe(1);
    expect(overview.indexed).toBe(0);
    expect(overview.documents[0]).toMatchObject({
      state: "FAILED", indexed: false,
      processing: { embeddingsStored: 0, error: "cota OpenAI excedida" },
    });
  });
});

describe("BackofficeController", () => {
  it("bloqueia painel e dados por padrão", async () => {
    vi.stubEnv("BACKOFFICE_ENABLED", "false");
    const controller = new BackofficeController({ overview: vi.fn() } as never);
    expect(() => controller.overview()).toThrow("desabilitado");
    await expect(controller.page()).rejects.toThrow("desabilitado");
  });

  it("informa como compilar a interface se o build React não existir", async () => {
    vi.stubEnv("BACKOFFICE_ENABLED", "true");
    vi.mocked(readFile).mockRejectedValueOnce(
      Object.assign(new Error("ENOENT"), { code: "ENOENT" }),
    );
    const controller = new BackofficeController({ overview: vi.fn() } as never);
    await expect(controller.page()).rejects.toThrow("npm run backoffice:build");
    expect(readFile).toHaveBeenCalledTimes(1);
  });

  it("serve HTML e consulta snapshot somente com opt-in", async () => {
    vi.stubEnv("BACKOFFICE_ENABLED", "true");
    const overview = vi.fn().mockResolvedValue({ total: 0 });
    const controller = new BackofficeController({ overview } as never);
    expect(await controller.overview()).toEqual({ total: 0 });
    vi.mocked(readFile).mockResolvedValueOnce("<!doctype html><title>Acervo de documentos</title>");
    expect((await controller.page()).includes("Acervo de documentos")).toBe(true);
    expect(readFile).toHaveBeenCalledWith(
      expect.stringContaining("apps/backoffice/dist/index.html"), "utf8",
    );
    expect(overview).toHaveBeenCalledOnce();
  });
});
