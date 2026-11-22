import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import type { Queue } from "bullmq";
import { PrismaService } from "../database/prisma.service.js";
import { EMBEDDING_QUEUE } from "../queue/queue.module.js";
import { embeddingModelIdentity } from "../embeddings/embedding-model-identity.js";
import { V0_EMBEDDING_MODEL } from "../embeddings/embedding-provider.js";

@Injectable()
export class BackofficeService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(EMBEDDING_QUEUE) private readonly embeddingQueue: Queue,
  ) {}

  /** Read-only live snapshot, one recent extraction/version per document. */
  async overview() {
    const modelIdentity = embeddingModelIdentity(V0_EMBEDDING_MODEL);
    const model = await this.prisma.embeddingModel.findUnique({
      where: {
        provider_modelName_dimensions_configHash: {
          provider: modelIdentity.provider,
          modelName: modelIdentity.modelName,
          dimensions: modelIdentity.dimensions,
          configHash: modelIdentity.configHash,
        },
      },
      select: { id: true },
    });
    const rows = await this.prisma.document.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
      select: {
        id: true, originalFilename: true, sha256: true,
        createdAt: true, sizeBytes: true, activeProcessingRunId: true,
        extractions: {
          take: 1,
          orderBy: { createdAt: "desc" },
          select: {
            id: true, status: true, errorMessage: true,
            _count: { select: { pages: true } },
            processingRuns: {
              take: 1,
              orderBy: { createdAt: "desc" },
              select: {
                id: true, status: true, errorMessage: true,
                _count: { select: { chunks: true } },
              },
            },
          },
        },
      },
    });

    const documents = await Promise.all(rows.map(async (doc) => {
      const extraction = doc.extractions[0] ?? null;
      const processing = extraction?.processingRuns[0] ?? null;
      const chunkCount = processing?._count.chunks ?? 0;
      const storedCount = processing && model ? await this.prisma.chunkEmbedding.count({
        where: {
          embeddingModelId: model.id,
          chunk: { processingRunId: processing.id },
        },
      }) : 0;
      const job = processing ? await this.embeddingQueue.getJob(processing.id) : null;
      const queueState = job ? await job.getState() : "none";
      const indexed = processing?.status === "READY" && chunkCount > 0 && storedCount === chunkCount;
      const failed = extraction?.status === "FAILED"
        || processing?.status === "FAILED" || queueState === "failed";
      const queued = extraction?.status === "QUEUED" || processing?.status === "QUEUED"
        || ["waiting", "waiting-children", "delayed", "prioritized"].includes(queueState);
      const state = failed ? "FAILED"
        : indexed ? "INDEXED"
        : processing?.status === "PROCESSING" ? "CHUNKING"
        : queueState === "active" ? "EMBEDDING"
        : extraction?.status === "PROCESSING" ? "EXTRACTING"
        : queued ? "QUEUED" : "AWAITING";
      return {
        id: doc.id,
        filename: doc.originalFilename,
        sha256: doc.sha256,
        createdAt: doc.createdAt,
        sizeBytes: doc.sizeBytes.toString(),
        activeProcessingRunId: doc.activeProcessingRunId,
        published: processing?.id === doc.activeProcessingRunId,
        state,
        indexed,
        extraction: extraction ? {
          id: extraction.id, status: extraction.status,
          pageCount: extraction._count.pages,
          error: extraction.errorMessage,
        } : null,
        processing: processing ? {
          id: processing.id, status: processing.status,
          chunkCount,
          embeddingsStored: storedCount,
          embeddingsExpected: chunkCount,
          queueState,
          error: processing.errorMessage ?? (queueState === "failed" ? job?.failedReason ?? null : null),
        } : null,
      };
    }));

    return {
      generatedAt: new Date().toISOString(),
      capabilities: {
        automaticUpload: process.env.AUTO_PIPELINE_ON_UPLOAD === "true"
          && process.env.EMBEDDING_JOBS_ENABLED === "true",
        canPublish: process.env.DOCUMENT_ACTIVATION_ENABLED === "true",
        automaticPublication: process.env.AUTO_PUBLISH_DOCUMENTS === "true",
      },
      total: documents.length,
      indexed: documents.filter((d) => d.indexed).length,
      published: documents.filter((d) => d.activeProcessingRunId !== null).length,
      awaiting: documents.filter((d) => d.state === "AWAITING").length,
      processing: documents.filter((d) => ["QUEUED", "EXTRACTING", "CHUNKING", "EMBEDDING"].includes(d.state)).length,
      // Compatibilidade com clientes anteriores: todos os documentos ainda não indexados.
      pending: documents.filter((d) => !d.indexed && d.state !== "FAILED").length,
      failed: documents.filter((d) => d.state === "FAILED").length,
      documents,
    };
  }
  /** Inspection is read-only. Keep history bounded; pagination loads actual page/chunk text separately. */
  async documentDetails(documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true, title: true, originalFilename: true, sourceUrl: true,
        sha256: true, sizeBytes: true, createdAt: true, activeProcessingRunId: true,
        extractions: {
          orderBy: { createdAt: "desc" }, take: 11,
          select: {
            id: true, status: true, extractorName: true, extractorVersion: true,
            createdAt: true, startedAt: true, finishedAt: true, errorMessage: true,
            _count: { select: { pages: true } },
            processingRuns: {
              orderBy: { createdAt: "desc" }, take: 11,
              select: {
                id: true, status: true, chunkingStrategy: true, strategyVersion: true,
                chunkSize: true, chunkOverlap: true, chunkUnit: true,
                createdAt: true, startedAt: true, finishedAt: true, errorMessage: true,
                _count: { select: { chunks: true } },
              },
            },
          },
        },
      },
    });
    if (!document) throw new NotFoundException("Documento não encontrado.");

    const modelIdentity = embeddingModelIdentity(V0_EMBEDDING_MODEL);
    const model = await this.prisma.embeddingModel.findUnique({
      where: {
        provider_modelName_dimensions_configHash: {
          provider: modelIdentity.provider,
          modelName: modelIdentity.modelName,
          dimensions: modelIdentity.dimensions,
          configHash: modelIdentity.configHash,
        },
      },
      select: { id: true },
    });

    const extractions = await Promise.all(document.extractions.slice(0, 10).map(async (extraction) => ({
      id: extraction.id,
      status: extraction.status,
      extractorName: extraction.extractorName,
      extractorVersion: extraction.extractorVersion,
      createdAt: extraction.createdAt,
      startedAt: extraction.startedAt,
      finishedAt: extraction.finishedAt,
      error: extraction.errorMessage,
      pageCount: extraction._count.pages,
      truncatedProcessingHistory: extraction.processingRuns.length > 10,
      processings: await Promise.all(extraction.processingRuns.slice(0, 10).map(async (run) => ({
        id: run.id,
        status: run.status,
        chunkingStrategy: run.chunkingStrategy,
        strategyVersion: run.strategyVersion,
        chunkSize: run.chunkSize,
        chunkOverlap: run.chunkOverlap,
        chunkUnit: run.chunkUnit,
        createdAt: run.createdAt,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        error: run.errorMessage,
        chunkCount: run._count.chunks,
        embeddingsStored: model ? await this.prisma.chunkEmbedding.count({
          where: { embeddingModelId: model.id, chunk: { processingRunId: run.id } },
        }) : 0,
      }))),
    })));

    return {
      id: document.id,
      title: document.title,
      filename: document.originalFilename,
      sourceUrl: document.sourceUrl,
      sha256: document.sha256,
      sizeBytes: document.sizeBytes.toString(),
      createdAt: document.createdAt,
      activeProcessingRunId: document.activeProcessingRunId,
      embeddingModel: {
        provider: modelIdentity.provider,
        modelName: modelIdentity.modelName,
        dimensions: modelIdentity.dimensions,
        configHash: modelIdentity.configHash,
      },
      truncatedExtractionHistory: document.extractions.length > 10,
      extractions,
    };
  }

  async documentPages(documentId: string, extractionRunId: string, page: number) {
    const extraction = await this.prisma.extractionRun.findFirst({
      where: { id: extractionRunId, documentId },
      select: { id: true },
    });
    if (!extraction) throw new NotFoundException("Extração não encontrada neste documento.");
    const where = { extractionRunId };
    const [total, items] = await Promise.all([
      this.prisma.page.count({ where }),
      this.prisma.page.findMany({
        where, orderBy: { number: "asc" }, skip: (page - 1) * 10, take: 10,
        select: { id: true, number: true, content: true, contentHash: true },
      }),
    ]);
    return { page, pageSize: 10, total, items };
  }

  async documentChunks(documentId: string, processingRunId: string, page: number) {
    const processing = await this.prisma.processingRun.findFirst({
      where: { id: processingRunId, extractionRun: { documentId } },
      select: { id: true },
    });
    if (!processing) throw new NotFoundException("Processamento não encontrado neste documento.");
    const identity = embeddingModelIdentity(V0_EMBEDDING_MODEL);
    const model = await this.prisma.embeddingModel.findUnique({
      where: {
        provider_modelName_dimensions_configHash: {
          provider: identity.provider,
          modelName: identity.modelName,
          dimensions: identity.dimensions,
          configHash: identity.configHash,
        },
      },
      select: { id: true },
    });
    const where = { processingRunId };
    const [total, chunks] = await Promise.all([
      this.prisma.chunk.count({ where }),
      this.prisma.chunk.findMany({
        where, orderBy: { chunkIndex: "asc" }, skip: (page - 1) * 10, take: 10,
        select: {
          id: true, chunkIndex: true, content: true,
          spans: {
            orderBy: { spanIndex: "asc" },
            select: {
              spanIndex: true, pageStartOffset: true, pageEndOffset: true,
              chunkStartOffset: true, chunkEndOffset: true,
              page: { select: { id: true, number: true } },
            },
          },
          embeddings: { where: { embeddingModelId: model?.id ?? "00000000-0000-0000-0000-000000000000" }, select: { id: true } },
        },
      }),
    ]);
    return {
      page, pageSize: 10, total,
      items: chunks.map(({ embeddings, ...chunk }) => ({
        ...chunk,
        indexed: embeddings.length > 0,
        sources: chunk.spans.map((span) => ({
          pageId: span.page.id,
          pageNumber: span.page.number,
          spanIndex: span.spanIndex,
          pageStartOffset: span.pageStartOffset,
          pageEndOffset: span.pageEndOffset,
          chunkStartOffset: span.chunkStartOffset,
          chunkEndOffset: span.chunkEndOffset,
        })),
        spans: undefined,
      })),
    };
  }

}
