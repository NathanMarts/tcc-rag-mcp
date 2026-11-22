import "reflect-metadata";
import "dotenv/config";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { Test } from "@nestjs/testing";
import type { INestApplication, INestApplicationContext } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../../src/app.module.js";
import { WorkerModule } from "../../src/worker.module.js";
import { PrismaService } from "../../src/database/prisma.service.js";
import { EMBEDDING_PROVIDER } from "../../src/embeddings/embedding-provider.token.js";
import { V0_EMBEDDING_MODEL } from "../../src/embeddings/embedding-provider.js";

describe("E2E: HTTP → BullMQ → Worker → Page", () => {
  let app: INestApplication;
  let worker: INestApplicationContext;
  let prisma: PrismaService;
  let storageRoot: string;
  let documentId: string | undefined;
  const fakeEmbedding = vi.fn(async (texts: readonly string[]) =>
    texts.map(() => Array.from({ length: 1536 }, (_, i) => i === 0 ? 1 : 0)));
  const priorEmbeddingJobsFlag = process.env.EMBEDDING_JOBS_ENABLED;
  const priorSearchFlag = process.env.SEMANTIC_SEARCH_ENABLED;
  const fakeQuery = vi.fn().mockResolvedValue(
    Array.from({ length: 1536 }, (_, i) => i === 0 ? 1 : 0),
  );

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL obrigatório para E2E");
    process.env.EMBEDDING_JOBS_ENABLED = "true";
    process.env.SEMANTIC_SEARCH_ENABLED = "true";
    storageRoot = await mkdtemp(join(tmpdir(), "tcc-e2e-"));
    process.env.DOCUMENT_STORAGE_PATH = storageRoot;
    const fakeProvider = {
      model: V0_EMBEDDING_MODEL,
      embedDocuments: fakeEmbedding,
      embedQuery: fakeQuery,
    };
    const testingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMBEDDING_PROVIDER)
      .useValue(fakeProvider)
      .compile();
    app = testingModule.createNestApplication();
    await app.init();
    const workerModule = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(EMBEDDING_PROVIDER)
      .useValue(fakeProvider)
      .compile();
    worker = await workerModule.init();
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
      const chunkIds = chunks.map((chunk) => chunk.id);
      const modelRows = await prisma.chunkEmbedding.findMany({
        where: { chunkId: { in: chunkIds } },
        select: { embeddingModelId: true },
      });
      await prisma.chunkEmbedding.deleteMany({ where: { chunkId: { in: chunkIds } } });
      await prisma.chunkSpan.deleteMany({ where: { chunkId: { in: chunkIds } } });
      await prisma.chunk.deleteMany({ where: { processingRunId: { in: processingIds } } });
      await prisma.processingRun.deleteMany({ where: { id: { in: processingIds } } });
      await prisma.page.deleteMany({ where: { extractionRunId: { in: runIds } } });
      await prisma.extractionRun.deleteMany({ where: { documentId } });
      await prisma.document.deleteMany({ where: { id: documentId } });
      await prisma.embeddingModel.deleteMany({
        where: {
          id: { in: [...new Set(modelRows.map((row) => row.embeddingModelId))] },
          embeddings: { none: {} },
        },
      });
    }
    if (app) await app.close();
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
    if (priorEmbeddingJobsFlag === undefined) delete process.env.EMBEDDING_JOBS_ENABLED;
    else process.env.EMBEDDING_JOBS_ENABLED = priorEmbeddingJobsFlag;
    if (priorSearchFlag === undefined) delete process.env.SEMANTIC_SEARCH_ENABLED;
    else process.env.SEMANTIC_SEARCH_ENABLED = priorSearchFlag;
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

    // Queue embedding generation from the persisted chunks. The worker's
    // provider is overridden with a deterministic fake: no external calls.
    const enqueued = await request(app.getHttpServer())
      .post(`/processings/${processingRunId}/embeddings`)
      .expect(201);
    expect(enqueued.body.status).toBe("QUEUED");

    let embeddingStatus: {
      indexed: boolean; storedCount: number; chunkCount: number;
      queueState: string; embeddingModelId: string | null;
    } | undefined;
    const embeddingDeadline = Date.now() + 30_000;
    while (Date.now() < embeddingDeadline) {
      const response = await request(app.getHttpServer())
        .get(`/processings/${processingRunId}/embeddings`)
        .expect(200);
      embeddingStatus = response.body;
      if (embeddingStatus?.indexed) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    expect(embeddingStatus?.indexed).toBe(true);
    expect(embeddingStatus?.storedCount).toBe(processing!.chunks.length);
    expect(embeddingStatus?.embeddingModelId).toBeTruthy();
    expect(fakeEmbedding).toHaveBeenCalled();
    const count = await prisma.chunkEmbedding.count({
      where: { chunk: { processingRunId } },
    });
    expect(count).toBe(processing!.chunks.length);

    // A second request must not re-run the paid provider.
    const invocations = fakeEmbedding.mock.calls.length;
    const repeated = await request(app.getHttpServer())
      .post(`/processings/${processingRunId}/embeddings`)
      .expect(201);
    expect(repeated.body.status).toBe("READY");
    expect(fakeEmbedding).toHaveBeenCalledTimes(invocations);

    // Search by cosine similarity in the fully indexed ProcessingRun.
    const searchResponse = await request(app.getHttpServer())
      .post(`/processings/${processingRunId}/search`)
      .send({ query: "Primeira pagina de teste", limit: 3 })
      .expect(200);
    const hits = searchResponse.body as Array<{
      chunkId: string; chunkIndex: number; content: string; score: number;
      document: {
        id: string; title: string; originalFilename: string; sourceUrl: string | null;
      };
      sources: Array<{
        pageId: string; pageNumber: number; extractionRunId: string;
        pageStartOffset: number; pageEndOffset: number;
        chunkStartOffset: number; chunkEndOffset: number; excerpt: string;
      }>;
    }>;
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThanOrEqual(3);
    expect(hits.every((hit) => hit.score > 0.99)).toBe(true);
    expect(hits.every((hit) => processing!.chunks.some((chunk) => chunk.content === hit.content)))
      .toBe(true);
    expect(fakeQuery).toHaveBeenCalledWith("Primeira pagina de teste");

    // Every result carries verifiable references to the PDF's original pages.
    for (const hit of hits) {
      expect(hit.document).toEqual({
        id: documentId,
        title: expect.any(String),
        originalFilename: "teste-e2e.pdf",
        sourceUrl: null,
      });
      expect(hit.sources.length).toBeGreaterThan(0);
      expect(hit.sources.map((source) => source.excerpt).join("")).toBe(hit.content);
      for (const source of hit.sources) {
        expect(source.extractionRunId).toBe(runId);
        expect(source.pageNumber).toBeGreaterThanOrEqual(1);
        const original = pageContents.get(source.pageNumber)!;
        expect(source.excerpt)
          .toBe(original.slice(source.pageStartOffset, source.pageEndOffset));
        expect(source.excerpt)
          .toBe(hit.content.slice(source.chunkStartOffset, source.chunkEndOffset));
      }
    }

    // Disabling search must reject requests before calling the paid provider.
    const searchCount = fakeQuery.mock.calls.length;
    process.env.SEMANTIC_SEARCH_ENABLED = "false";
    await request(app.getHttpServer())
      .post(`/processings/${processingRunId}/search`)
      .send({ query: "Texto", limit: 2 })
      .expect(503);
    expect(fakeQuery).toHaveBeenCalledTimes(searchCount);
  });
});
