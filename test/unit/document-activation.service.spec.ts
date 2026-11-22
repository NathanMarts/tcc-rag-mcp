import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentActivationService } from "../../src/documents/document-activation.service.js";
import { DocumentActivationController } from "../../src/documents/document-activation.controller.js";

const documentId = "563d8f0a-08f0-4c7d-9e80-664980b5a72b";
const runId = "8ff05911-9d53-4912-a48c-dc77eeabfb5c";

function fixture() {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: documentId, activeProcessingRunId: null }]),
    processingRun: {
      findUnique: vi.fn().mockResolvedValue({
        status: "READY", extractionRun: { status: "READY", documentId },
      }),
    },
    chunk: { count: vi.fn().mockResolvedValue(2) },
    embeddingModel: { findUnique: vi.fn().mockResolvedValue({ id: "model-1" }) },
    chunkEmbedding: { count: vi.fn().mockResolvedValue(2) },
    document: { update: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    document: {
      findUnique: vi.fn().mockResolvedValue({ id: documentId, activeProcessingRunId: runId }),
    },
    $transaction: vi.fn().mockImplementation(async (fn: (arg: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const service = new DocumentActivationService(prisma as never);
  return { tx, prisma, service };
}

describe("DocumentActivationService — publicação de versões", () => {
  it("ativa versão READY e totalmente indexada sem chamadas pagas", async () => {
    const { service, prisma, tx } = fixture();
    expect(await service.activate(documentId, runId)).toEqual({
      documentId, activeProcessingRunId: runId, chunkCount: 2, indexed: true,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.document.update).toHaveBeenCalledWith({
      where: { id: documentId }, data: { activeProcessingRunId: runId },
    });
    expect(tx.embeddingModel.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        provider_modelName_dimensions_configHash: expect.objectContaining({
          provider: "openai", modelName: "text-embedding-3-small", dimensions: 1536,
        }),
      },
    }));
  });

  it("rejeita UUID inválido antes de tocar o banco", async () => {
    const { service, prisma } = fixture();
    await expect(service.activate(documentId, "id-inválido")).rejects.toThrow("UUID");
    await expect(service.activate(documentId, null)).rejects.toThrow("UUID");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejeita documento inexistente", async () => {
    const { service, tx } = fixture();
    tx.$queryRaw.mockResolvedValue([]);
    await expect(service.activate(documentId, runId)).rejects.toThrow("Documento não encontrado");
    expect(tx.document.update).not.toHaveBeenCalled();
  });

  it("rejeita processamento inexistente ou pertencente a outro documento", async () => {
    const missing = fixture();
    missing.tx.processingRun.findUnique.mockResolvedValue(null);
    await expect(missing.service.activate(documentId, runId)).rejects.toThrow("não encontrada");
    expect(missing.tx.document.update).not.toHaveBeenCalled();

    const wrong = fixture();
    wrong.tx.processingRun.findUnique.mockResolvedValue({
      status: "READY", extractionRun: { status: "READY", documentId: "outro-doc" },
    });
    await expect(wrong.service.activate(documentId, runId)).rejects.toThrow("não pertence");
    expect(wrong.tx.document.update).not.toHaveBeenCalled();
  });

  it("impede publicar ProcessingRun ou ExtractionRun não READY", async () => {
    const processing = fixture();
    processing.tx.processingRun.findUnique.mockResolvedValue({
      status: "PROCESSING", extractionRun: { status: "READY", documentId },
    });
    await expect(processing.service.activate(documentId, runId)).rejects.toThrow("READY");
    expect(processing.tx.document.update).not.toHaveBeenCalled();

    const extraction = fixture();
    extraction.tx.processingRun.findUnique.mockResolvedValue({
      status: "READY", extractionRun: { status: "FAILED", documentId },
    });
    await expect(extraction.service.activate(documentId, runId)).rejects.toThrow("READY");
    expect(extraction.tx.document.update).not.toHaveBeenCalled();
  });

  it("impede ativar run vazia, parcialmente indexada ou com outro modelo", async () => {
    const empty = fixture();
    empty.tx.chunk.count.mockResolvedValue(0);
    await expect(empty.service.activate(documentId, runId)).rejects.toThrow("sem chunks");
    expect(empty.tx.document.update).not.toHaveBeenCalled();

    const partial = fixture();
    partial.tx.chunkEmbedding.count.mockResolvedValue(1);
    await expect(partial.service.activate(documentId, runId)).rejects.toThrow("completamente indexada");
    expect(partial.tx.document.update).not.toHaveBeenCalled();

    const noModel = fixture();
    noModel.tx.embeddingModel.findUnique.mockResolvedValue(null);
    await expect(noModel.service.activate(documentId, runId)).rejects.toThrow("completamente indexada");
    expect(noModel.tx.document.update).not.toHaveBeenCalled();
  });

  it("devolve ponteiro atual e permite desativação explícita", async () => {
    const { service, tx } = fixture();
    expect(await service.get(documentId)).toEqual({ documentId, activeProcessingRunId: runId });
    expect(await service.deactivate(documentId)).toEqual({ documentId, activeProcessingRunId: null });
    expect(tx.document.update).toHaveBeenCalledWith({
      where: { id: documentId }, data: { activeProcessingRunId: null },
    });
  });

  it("rejeita ler ou desativar documentos inexistentes", async () => {
    const missingGet = fixture();
    missingGet.prisma.document.findUnique.mockResolvedValue(null);
    await expect(missingGet.service.get(documentId)).rejects.toThrow("não encontrado");

    const missingDel = fixture();
    missingDel.tx.$queryRaw.mockResolvedValue([]);
    await expect(missingDel.service.deactivate(documentId)).rejects.toThrow("não encontrado");
    expect(missingDel.tx.document.update).not.toHaveBeenCalled();
  });
});

describe("DocumentActivationController — autorização operacional local", () => {
  beforeEach(() => vi.stubEnv("DOCUMENT_ACTIVATION_ENABLED", "true"));
  afterEach(() => vi.unstubAllEnvs());

  it("encaminha publicação e desativação ao serviço", async () => {
    const activate = vi.fn().mockResolvedValue({ activeProcessingRunId: runId });
    const deactivate = vi.fn().mockResolvedValue({ activeProcessingRunId: null });
    const get = vi.fn().mockResolvedValue({ activeProcessingRunId: runId });
    const controller = new DocumentActivationController({ activate, deactivate, get } as never);
    expect(await controller.activate(documentId, { processingRunId: runId }))
      .toEqual({ activeProcessingRunId: runId });
    expect(await controller.get(documentId)).toEqual({ activeProcessingRunId: runId });
    expect(await controller.deactivate(documentId)).toEqual({ activeProcessingRunId: null });
    expect(activate).toHaveBeenCalledWith(documentId, runId);
    expect(deactivate).toHaveBeenCalledWith(documentId);
  });

  it("mantém alterações desabilitadas por padrão", async () => {
    vi.stubEnv("DOCUMENT_ACTIVATION_ENABLED", "false");
    const activate = vi.fn();
    const deactivate = vi.fn();
    const controller = new DocumentActivationController({ activate, deactivate } as never);
    expect(() => controller.activate(documentId, { processingRunId: runId })).toThrow("desabilitada");
    expect(() => controller.deactivate(documentId)).toThrow("desabilitada");
    expect(activate).not.toHaveBeenCalled();
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("rejeita payload sem id do processamento", () => {
    const controller = new DocumentActivationController({ activate: vi.fn() } as never);
    expect(() => controller.activate(documentId, {})).toThrow("processingRunId");
    expect(() => controller.activate(documentId, { processingRunId: 123 })).toThrow("processingRunId");
  });
});
