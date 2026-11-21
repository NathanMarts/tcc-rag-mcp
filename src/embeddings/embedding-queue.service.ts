import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import type { Queue } from "bullmq";
import { PrismaService } from "../database/prisma.service.js";
import { EMBEDDING_QUEUE } from "../queue/queue.module.js";
import { V0_EMBEDDING_MODEL } from "./embedding-provider.js";
import { embeddingModelIdentity } from "./embedding-model-identity.js";

export interface EmbeddingJob {
  processingRunId: string;
}

@Injectable()
export class EmbeddingQueueService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(EMBEDDING_QUEUE) private readonly queue: Queue<EmbeddingJob>,
  ) {}

  /** Observable index state; ProcessingRun.status continues to mean chunking status. */
  async status(processingRunId: string) {
    const run = await this.prisma.processingRun.findUnique({
      where: { id: processingRunId },
      select: { status: true },
    });
    if (!run) throw new NotFoundException("ProcessingRun não encontrada.");

    const chunkCount = await this.prisma.chunk.count({ where: { processingRunId } });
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
    const storedCount = model
      ? await this.prisma.chunkEmbedding.count({
          where: { embeddingModelId: model.id, chunk: { processingRunId } },
        })
      : 0;
    const job = await this.queue.getJob(processingRunId);
    return {
      processingRunId,
      chunkingStatus: run.status,
      chunkCount,
      storedCount,
      indexed: chunkCount > 0 && storedCount === chunkCount,
      queueState: job ? await job.getState() : "none",
      embeddingModelId: model?.id ?? null,
    };
  }

  /** Explicit opt-in: no paid jobs are accepted in the API by default. */
  async enqueue(processingRunId: string) {
    if (process.env.EMBEDDING_JOBS_ENABLED !== "true") {
      throw new ServiceUnavailableException("Geração de embeddings desabilitada neste ambiente.");
    }
    const state = await this.status(processingRunId);
    if (state.chunkingStatus !== "READY" || state.chunkCount < 1) {
      throw new ConflictException("A ProcessingRun precisa ter chunks READY antes da indexação.");
    }
    if (state.indexed) {
      return { processingRunId, jobId: processingRunId, status: "READY" as const };
    }
    if (state.storedCount > 0) {
      throw new ConflictException("Indexação parcialmente persistida; revisão necessária.");
    }
    if (state.queueState !== "none") {
      return { processingRunId, jobId: processingRunId, status: state.queueState };
    }

    await this.queue.add("generate-embeddings", { processingRunId }, {
      jobId: processingRunId,
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: { age: 604800, count: 2000 },
      removeOnFail: { age: 604800, count: 2000 },
    });
    return { processingRunId, jobId: processingRunId, status: "QUEUED" as const };
  }
}
