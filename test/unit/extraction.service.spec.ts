import { describe, expect, it, vi } from "vitest";
import { NotFoundException, InternalServerErrorException } from "@nestjs/common";
import { ExtractionService } from "../../src/extraction/extraction.service.js";

describe("ExtractionService — unidade", () => {
  it("não enfileira um documento inexistente", async () => {
    const prisma = { document: { findUnique: vi.fn().mockResolvedValue(null) } };
    const queue = { add: vi.fn() };
    const service = new ExtractionService(prisma as never, queue as never);
    await expect(service.enqueue("inexistente")).rejects.toBeInstanceOf(NotFoundException);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("publica o job referenciando a ExtractionRun persistida", async () => {
    const prisma = {
      document: { findUnique: vi.fn().mockResolvedValue({ id: "doc-1" }) },
      extractionRun: { create: vi.fn().mockResolvedValue({ id: "run-1" }) },
    };
    const queue = { add: vi.fn().mockResolvedValue({ id: "run-1" }) };
    const service = new ExtractionService(prisma as never, queue as never);
    expect(await service.enqueue("doc-1")).toEqual({
      extractionRunId: "run-1", documentId: "doc-1", status: "QUEUED",
    });
    expect(queue.add).toHaveBeenCalledWith(
      "extract-document",
      { extractionRunId: "run-1" },
      expect.objectContaining({ jobId: "run-1", attempts: 3 }),
    );
  });

  it("marca FAILED quando não consegue publicar no Redis", async () => {
    const update = vi.fn().mockResolvedValue({});
    const prisma = {
      document: { findUnique: vi.fn().mockResolvedValue({ id: "doc-1" }) },
      extractionRun: {
        create: vi.fn().mockResolvedValue({ id: "run-1" }),
        update,
      },
    };
    const queue = { add: vi.fn().mockRejectedValue(new Error("Redis fora")) };
    const service = new ExtractionService(prisma as never, queue as never);
    await expect(service.enqueue("doc-1")).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "run-1" },
      data: expect.objectContaining({ status: "FAILED" }),
    }));
  });
});
