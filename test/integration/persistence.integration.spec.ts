import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client.js";

describe("PostgreSQL + pgvector — integração", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL obrigatório para testes de integração");
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
    await prisma.$connect();
  });

  afterAll(async () => { await prisma?.$disconnect(); });

  it("mantém unicidade das páginas por execução e restrição de chunking", async () => {
    const id = randomUUID();
    await prisma.document.create({
      data: {
        id, title: "Teste de integração", originalFilename: "teste.pdf",
        storageKey: `tests/${id}.pdf`, sha256: "a".repeat(64), sizeBytes: 100n,
      },
    });
    try {
      const extraction = await prisma.extractionRun.create({
        data: { documentId: id, extractorName: "test", extractorVersion: "1", status: "READY" },
      });
      await prisma.page.create({ data: { extractionRunId: extraction.id, number: 1, content: "Texto" } });
      await expect(prisma.page.create({
        data: { extractionRunId: extraction.id, number: 1, content: "Duplicada" },
      })).rejects.toThrow();

      await expect(prisma.processingRun.create({
        data: {
          extractionRunId: extraction.id, chunkingStrategy: "recursive",
          strategyVersion: "1", chunkSize: 100, chunkOverlap: 100, chunkUnit: "TOKEN",
        },
      })).rejects.toThrow();
    } finally {
      const extractions = await prisma.extractionRun.findMany({
        where: { documentId: id }, select: { id: true },
      });
      const ids = extractions.map((run) => run.id);
      await prisma.page.deleteMany({ where: { extractionRunId: { in: ids } } });
      await prisma.extractionRun.deleteMany({ where: { documentId: id } });
      await prisma.document.delete({ where: { id } });
    }
  });

  it("permite rollback de uma transação sem publicar alterações", async () => {
    const id = randomUUID();
    try {
      await expect(prisma.$transaction(async (tx) => {
        await tx.document.create({
          data: {
            id, title: "Rollback", originalFilename: "rollback.pdf",
            storageKey: `tests/${id}.pdf`, sha256: "b".repeat(64), sizeBytes: 42n,
          },
        });
        throw new Error("falha forçada");
      })).rejects.toThrow("falha forçada");
      expect(await prisma.document.findUnique({ where: { id } })).toBeNull();
    } finally {
      await prisma.document.deleteMany({ where: { id } });
    }
  });

  it("mantém a extensão vector disponível", async () => {
    const rows = await prisma.$queryRaw<Array<{ installed: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS installed
    `;
    expect(rows[0]?.installed).toBe(true);
  });
});
