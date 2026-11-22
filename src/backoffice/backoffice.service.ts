import { Injectable } from "@nestjs/common";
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
}
