import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentsController } from "../../src/documents/documents.controller.js";

const file = {
  buffer: Buffer.from("%PDF-1.7 test"),
  originalname: "ata.pdf",
  mimetype: "application/pdf",
  size: 13,
};

function fixture() {
  const docs = {
    createFromUpload: vi.fn().mockResolvedValue({
      id: "doc-123", title: "Ata", originalFilename: "ata.pdf",
    }),
    list: vi.fn().mockResolvedValue([]),
  };
  const extraction = {
    enqueue: vi.fn().mockResolvedValue({
      extractionRunId: "ext-123", documentId: "doc-123", status: "QUEUED",
    }),
  };
  const controller = new DocumentsController(docs as never, extraction as never);
  return { docs, extraction, controller };
}

describe("DocumentsController — upload automático com custo opt-in", () => {
  beforeEach(() => {
    vi.stubEnv("AUTO_PIPELINE_ON_UPLOAD", "false");
    vi.stubEnv("EMBEDDING_JOBS_ENABLED", "false");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("mantém upload manual sem enfileirar quando automação está desligada", async () => {
    const { controller, extraction, docs } = fixture();
    expect(await controller.upload(file)).toEqual({
      id: "doc-123", title: "Ata", originalFilename: "ata.pdf",
    });
    expect(extraction.enqueue).not.toHaveBeenCalled();
    expect(docs.createFromUpload).toHaveBeenCalledOnce();
  });

  it("recusa iniciar automação paga sem permissão antes de salvar PDF", async () => {
    vi.stubEnv("AUTO_PIPELINE_ON_UPLOAD", "true");
    const { controller, extraction, docs } = fixture();
    await expect(controller.upload(file)).rejects.toThrow("EMBEDDING_JOBS_ENABLED");
    expect(docs.createFromUpload).not.toHaveBeenCalled();
    expect(extraction.enqueue).not.toHaveBeenCalled();
  });

  it("upload automático enfileira a extração e retorna seu identificador", async () => {
    vi.stubEnv("AUTO_PIPELINE_ON_UPLOAD", "true");
    vi.stubEnv("EMBEDDING_JOBS_ENABLED", "true");
    const { controller, extraction } = fixture();
    const result = await controller.upload(file);
    expect(result).toMatchObject({
      id: "doc-123", processing: { extractionRunId: "ext-123", status: "QUEUED" },
    });
    expect(extraction.enqueue).toHaveBeenCalledWith("doc-123", { automatic: true });
  });

  it("permite iniciar automação para PDF cadastrado anteriormente", async () => {
    vi.stubEnv("AUTO_PIPELINE_ON_UPLOAD", "true");
    vi.stubEnv("EMBEDDING_JOBS_ENABLED", "true");
    const { controller, extraction } = fixture();
    expect(await controller.autoProcess("doc-123")).toMatchObject({ status: "QUEUED" });
    expect(extraction.enqueue).toHaveBeenCalledWith("doc-123", { automatic: true });
  });

  it("não permite automação retroativa quando flag estiver desabilitada", () => {
    const { controller, extraction } = fixture();
    expect(() => controller.autoProcess("doc-123")).toThrow("desabilitado");
    expect(extraction.enqueue).not.toHaveBeenCalled();
  });
});
