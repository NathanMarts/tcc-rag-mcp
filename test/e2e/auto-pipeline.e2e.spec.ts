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

describe("E2E — upload aciona extração, chunks, embeddings e publicação", () => {
  let app: INestApplication;
  let worker: INestApplicationContext;
  let prisma: PrismaService;
  let storageRoot: string;
  let documentId: string | undefined;
  const oldEnv = {
    auto: process.env.AUTO_PIPELINE_ON_UPLOAD,
    embeddings: process.env.EMBEDDING_JOBS_ENABLED,
    publish: process.env.AUTO_PUBLISH_DOCUMENTS,
    storage: process.env.DOCUMENT_STORAGE_PATH,
  };
  const embedDocuments = vi.fn(async (texts: readonly string[]) =>
    texts.map(() => Array.from({ length: 1536 }, (_, i) => i === 0 ? 1 : 0)));

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL obrigatório para E2E");
    storageRoot = await mkdtemp(join(tmpdir(), "tcc-auto-e2e-"));
    process.env.DOCUMENT_STORAGE_PATH = storageRoot;
    process.env.AUTO_PIPELINE_ON_UPLOAD = "true";
    process.env.EMBEDDING_JOBS_ENABLED = "true";
    process.env.AUTO_PUBLISH_DOCUMENTS = "true";
    const provider = {
      model: V0_EMBEDDING_MODEL,
      embedDocuments,
      embedQuery: vi.fn().mockResolvedValue(
        Array.from({ length: 1536 }, (_, i) => i === 0 ? 1 : 0),
      ),
    };
    const appModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMBEDDING_PROVIDER)
      .useValue(provider)
      .compile();
    app = appModule.createNestApplication();
    await app.init();

    const workerModule = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(EMBEDDING_PROVIDER)
      .useValue(provider)
      .compile();
    worker = await workerModule.init();
    prisma = app.get(PrismaService);
  }, 30000);

  afterAll(async () => {
    if (worker) await worker.close();
    if (documentId && prisma) {
      await prisma.document.update({
        where: { id: documentId }, data: { activeProcessingRunId: null },
      });
      const extractions = await prisma.extractionRun.findMany({
        where: { documentId }, select: { id: true },
      });
      const extractionIds = extractions.map((x) => x.id);
      const runs = await prisma.processingRun.findMany({
        where: { extractionRunId: { in: extractionIds } }, select: { id: true },
      });
      const processingIds = runs.map((x) => x.id);
      const chunks = await prisma.chunk.findMany({
        where: { processingRunId: { in: processingIds } }, select: { id: true },
      });
      const chunkIds = chunks.map((x) => x.id);
      const models = await prisma.chunkEmbedding.findMany({
        where: { chunkId: { in: chunkIds } }, select: { embeddingModelId: true },
      });
      await prisma.chunkEmbedding.deleteMany({ where: { chunkId: { in: chunkIds } } });
      await prisma.chunkSpan.deleteMany({ where: { chunkId: { in: chunkIds } } });
      await prisma.chunk.deleteMany({ where: { processingRunId: { in: processingIds } } });
      await prisma.processingRun.deleteMany({ where: { id: { in: processingIds } } });
      await prisma.page.deleteMany({ where: { extractionRunId: { in: extractionIds } } });
      await prisma.extractionRun.deleteMany({ where: { documentId } });
      await prisma.document.delete({ where: { id: documentId } });
      await prisma.embeddingModel.deleteMany({
        where: {
          id: { in: [...new Set(models.map((model) => model.embeddingModelId))] },
          embeddings: { none: {} },
        },
      });
    }
    if (app) await app.close();
    if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
    for (const [key, value] of Object.entries({
      AUTO_PIPELINE_ON_UPLOAD: oldEnv.auto,
      EMBEDDING_JOBS_ENABLED: oldEnv.embeddings,
      AUTO_PUBLISH_DOCUMENTS: oldEnv.publish,
      DOCUMENT_STORAGE_PATH: oldEnv.storage,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }, 30000);

  it("faz apenas upload e publica automaticamente uma versão completa", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage([595, 842]).drawText("Ata sobre uma votacao ficticia", { x: 75, y: 700, font, size: 16 });
    pdf.addPage([595, 842]).drawText("A proposta foi aprovada por nove votos", { x: 75, y: 700, font, size: 16 });
    const bytes = await pdf.save();
    const upload = await request(app.getHttpServer())
      .post("/documents")
      .attach("file", Buffer.from(bytes), "auto-test.pdf")
      .expect(201);
    documentId = upload.body.id;
    const extractionRunId: string = upload.body.processing.extractionRunId;
    expect(upload.body.processing.status).toBe("QUEUED");

    let activeId: string | null = null;
    const deadline = Date.now() + 40000;
    while (Date.now() < deadline) {
      const doc = await prisma.document.findUniqueOrThrow({
        where: { id: documentId }, select: { activeProcessingRunId: true },
      });
      activeId = doc.activeProcessingRunId;
      if (activeId) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    expect(activeId).toBeTruthy();

    const run = await prisma.processingRun.findUniqueOrThrow({
      where: { id: activeId! },
      include: { extractionRun: true, chunks: true },
    });
    expect(run.status).toBe("READY");
    expect(run.extractionRunId).toBe(extractionRunId);
    expect(run.extractionRun.status).toBe("READY");
    expect(run.chunks.length).toBeGreaterThan(0);
    expect(run.chunkingOptions).toMatchObject({ automaticPipeline: true });
    const embeddings = await prisma.chunkEmbedding.count({
      where: { chunk: { processingRunId: activeId! } },
    });
    expect(embeddings).toBe(run.chunks.length);
    expect(embedDocuments).toHaveBeenCalled();
  }, 50000);
});
