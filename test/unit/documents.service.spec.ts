import { describe, expect, it, vi } from "vitest";
import { BadRequestException } from "@nestjs/common";
import { DocumentsService } from "../../src/documents/documents.service.js";

describe("DocumentsService — unidade", () => {
  it("rejeita arquivo que não começa com %PDF- antes de gravar", async () => {
    const prisma = { document: { create: vi.fn() } };
    const service = new DocumentsService(prisma as never);
    await expect(service.createFromUpload({
      buffer: Buffer.from("não é um PDF"),
      originalname: "invalido.pdf",
      mimetype: "application/pdf",
      size: 12,
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.document.create).not.toHaveBeenCalled();
  });

  it("rejeita upload vazio", async () => {
    const service = new DocumentsService({} as never);
    await expect(service.createFromUpload({
      buffer: Buffer.alloc(0),
      originalname: "vazio.pdf",
      mimetype: "application/pdf",
      size: 0,
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("converte BigInt em string na listagem JSON", async () => {
    const findMany = vi.fn().mockResolvedValue([{
      id: "exemplo", title: "Ata", originalFilename: "ata.pdf", sha256: "abc",
      sizeBytes: 75396n, createdAt: new Date("2026-11-19T00:00:00Z"),
      activeProcessingRunId: null,
    }]);
    const service = new DocumentsService({ document: { findMany } } as never);
    expect((await service.list())[0]?.sizeBytes).toBe("75396");
  });
});
