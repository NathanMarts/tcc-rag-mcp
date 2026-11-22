import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import type { Job } from "bullmq";
import { EMBEDDING_QUEUE } from "../queue/queue.module.js";
import { ChunkEmbeddingGenerationService } from "./chunk-embedding-generation.service.js";
import { DocumentActivationService } from "../documents/document-activation.service.js";
import { PrismaService } from "../database/prisma.service.js";
import type { EmbeddingJob } from "./embedding-queue.service.js";

@Injectable()
@Processor(EMBEDDING_QUEUE, { concurrency: 1 })
export class EmbeddingProcessor extends WorkerHost {
  constructor(
    private readonly generation: ChunkEmbeddingGenerationService,
    private readonly prisma: PrismaService,
    private readonly activation: DocumentActivationService,
  ) {
    super();
  }

  override async process(job: Job<EmbeddingJob>) {
    if (job.name !== "generate-embeddings") {
      throw new Error(`Job desconhecido: ${job.name}`);
    }
    const result = await this.generation.generate(job.data.processingRunId);

    // Publication needs a separate explicit opt-in: indexing alone should
    // never make a document searchable in environments that require review.
    if (process.env.AUTO_PUBLISH_DOCUMENTS === "true") {
      const run = await this.prisma.processingRun.findUnique({
        where: { id: job.data.processingRunId },
        select: {
          chunkingOptions: true,
          extractionRun: { select: { documentId: true } },
        },
      });
      const options = run?.chunkingOptions;
      if (options !== null && typeof options === "object"
        && !Array.isArray(options) && "automaticPipeline" in options
        && options.automaticPipeline === true && run) {
        await this.activation.activate(run.extractionRun.documentId, job.data.processingRunId);
      }
    }
    return result;
  }
}
