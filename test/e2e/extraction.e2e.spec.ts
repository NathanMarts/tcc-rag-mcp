import "reflect-metadata";
import "dotenv/config";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { Test } from "@nestjs/testing";
import { NestFactory } from "@nestjs/core";
import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../../src/app.module.js";
import { WorkerModule } from "../../src/worker.module.js";
import { PrismaService } from "../../src/database/prisma.service.js";

describe("E2E: HTTP → BullMQ → Worker → Page", () => {
  let app: INestApplication;
  let worker: INestApplicationContext;
  let prisma: PrismaService;
  let storageRoot: string;
  let documentId: string | undefined;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL obrigatório para E2E");
    storageRoot = await mkdtemp(join(tmpdir(), "tcc-e2e-"));
    process.env.DOCUMENT_STORAGE_PATH = storageRoot;
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = testingModule.createNestApplication();
    await app.init();
    worker = await NestFactory.createApplicationContext(WorkerModule, { logger: false });
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (worker) await worker.close();
    if (documentId && prisma) {
      const extractions = await prisma.extractionRun.findMany({
        where: { documentId }, select: { id: true },
      });
      const runIds = extractions.map((run) => run.id);
      const processings = await prisma.processingRun.findMany({
        where: { extractionRunId: { in: runIds } }, select: { id: true },
      });
      const processingIds = processings.map((run) => run.id);
      const chunks = await prisma.chunk.findMany({
        where: { processingRunId: { in: processingIds } }, select: { id: true },
      });
      await prisma.chunkSpan.deleteMany({ where: { chunkId: { in: chunks.map((chunk) => chunk.id) } } });
      await prisma.chunk.deleteMany({ where: { processingRunId: { in: processingIds } } });
      await prisma.processingRun.deleteMany({ where: { id: { in: processingIds } } });
      await prisma.page.deleteMany({ where: { extractionRunId: { in: runIds } } });
      await prisma.extractionRun.deleteMany({ where: { documentId } });
      await prisma.document.deleteMany({ where: { id: documentId } });
    }
    if (app) await app.close();
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
  });

  it("envia PDF e extrai duas páginas com referência correta", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage([595, 842]).drawText("Primeira pagina de teste", { x: 80, y: 720, font, size: 16 });
    pdf.addPage([595, 842]).drawText("Segunda pagina de teste", { x: 80, y: 720, font, size: 16 });
    const bytes = await pdf.save();

    const upload = await request(app.getHttpServer())
      .post("/documents")
      .attach("file", Buffer.from(bytes), "teste-e2e.pdf")
      .expect(201);
    documentId = upload.body.id;
    expect(upload.body.sha256).toMatch(/^[a-f0-9]{64}$/);

    const queued = await request(app.getHttpServer())
      .post(`/documents/${documentId}/extractions`)
      .expect(201);
    expect(queued.body.status).toBe("QUEUED");
    const runId: string = queued.body.extractionRunId;
    let result: { status: string; pages: Array<{ number: number; content: string }> } | undefined;

    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      const response = await request(app.getHttpServer())
        .get(`/documents/${documentId}/extractions/${runId}`)
        .expect(200);
      result = response.body;
      if (result?.status === "READY" || result?.status === "FAILED") break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    expect(result?.status).toBe("READY");
    expect(result?.pages).toHaveLength(2);
    expect(result?.pages.map((p) => p.number)).toEqual([1, 2]);
    expect(result?.pages[0]?.content).toContain("Primeira pagina de teste");
    expect(result?.pages[1]?.content).toContain("Segunda pagina de teste");

    // Continue through the independent asynchronous chunking queue.
    const queuedChunking = await request(app.getHttpServer())
      .post(`/extractions/${runId}/processings`)
      .send({ chunkSize: 38, chunkOverlap: 5, unit: "CHARACTER" })
      .expect(201);
    expect(queuedChunking.body.status).toBe("QUEUED");
    const processingRunId: string = queuedChunking.body.processingRunId;
    let processing: {
      status: string;
      chunks: Array<{
        content: string;
        spans: Array<{
          pageId: string; pageStartOffset: number; pageEndOffset: number;
          chunkStartOffset: number; chunkEndOffset: number;
          page: { number: number; extractionRunId: string };
        }>;
      }>;
    } | undefined;

    const processingDeadline = Date.now() + 30_000;
    while (Date.now() < processingDeadline) {
      const response = await request(app.getHttpServer())
        .get(`/processings/${processingRunId}`)
        .expect(200);
      processing = response.body;
      if (processing?.status === "READY" || processing?.status === "FAILED") break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    expect(processing?.status).toBe("READY");
    expect(processing?.chunks.length).toBeGreaterThan(1);
    const pageContents = new Map(result!.pages.map((page) => [page.number, page.content]));
    for (const chunk of processing!.chunks) {
      const rebuilt = chunk.spans.map((span) => {
        expect(span.page.extractionRunId).toBe(runId);
        const text = pageContents.get(span.page.number)!;
        const part = text.slice(span.pageStartOffset, span.pageEndOffset);
        expect(part).toBe(chunk.content.slice(span.chunkStartOffset, span.chunkEndOffset));
        return part;
      }).join("");
      expect(rebuilt).toBe(chunk.content);
    }
  });
});
