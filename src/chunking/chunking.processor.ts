import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import type { Job } from "bullmq";
import { CHUNKING_QUEUE } from "../queue/queue.module.js";
import { ChunkingService } from "./chunking.service.js";
import { PrismaService } from "../database/prisma.service.js";
import { EmbeddingQueueService } from "../embeddings/embedding-queue.service.js";
import type { ChunkingJob } from "./chunking-queue.service.js";

@Injectable()
@Processor(CHUNKING_QUEUE, { concurrency: 1 })
export class ChunkingProcessor extends WorkerHost {
  constructor(
    private readonly chunking: ChunkingService,
    private readonly prisma: PrismaService,
    private readonly embeddingQueue: EmbeddingQueueService,
  ) { super(); }

  override async process(job: Job<ChunkingJob>) {
    if (job.name !== "process-chunks") throw new Error(`Job desconhecido: ${job.name}`);
    const result = await this.chunking.execute(job.data.processingRunId);
    const run = await this.prisma.processingRun.findUnique({
      where: { id: job.data.processingRunId },
      select: { chunkingOptions: true },
    });
    const options = run?.chunkingOptions;
    const automatic = options !== null && typeof options === "object"
      && !Array.isArray(options) && "automaticPipeline" in options
      && options.automaticPipeline === true;
    if (automatic) {
      // A paid request is accepted only with the embedding opt-in enabled.
      await this.embeddingQueue.enqueue(job.data.processingRunId);
    }
    return result;
  }
}
