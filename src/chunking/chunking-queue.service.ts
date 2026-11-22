import { Injectable, InternalServerErrorException } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import type { Queue } from "bullmq";
import { CHUNKING_QUEUE } from "../queue/queue.module.js";
import { ChunkingService } from "./chunking.service.js";
import type { ChunkingOptions } from "./recursive-character-chunking.strategy.js";

export interface ChunkingJob { processingRunId: string }

@Injectable()
export class ChunkingQueueService {
  constructor(
    private readonly chunking: ChunkingService,
    @InjectQueue(CHUNKING_QUEUE) private readonly queue: Queue<ChunkingJob>,
  ) {}

  async enqueue(extractionRunId: string, options: ChunkingOptions) {
    const run = await this.chunking.prepare(extractionRunId, options);
    try {
      await this.queue.add("process-chunks", { processingRunId: run.processingRunId }, {
        jobId: run.processingRunId,
        attempts: 3,
        backoff: { type: "exponential", delay: 1500 },
        removeOnComplete: { age: 86400, count: 500 },
        removeOnFail: { age: 604800, count: 500 },
      });
    } catch {
      await this.chunking.markQueueFailure(run.processingRunId);
      throw new InternalServerErrorException("Não foi possível enfileirar o chunking.");
    }
    return run;
  }
  /** Continue a versioned upload without reprocessing or creating duplicate runs. */
  async enqueueAutomatic(extractionRunId: string) {
    const run = await this.chunking.prepareAutomatic(extractionRunId, {
      chunkSize: 500, chunkOverlap: 100, unit: "CHARACTER",
    });
    if (run.status === "READY") return run;
    if (run.status === "FAILED") {
      throw new InternalServerErrorException(
        "Processamento automático anterior falhou; requer revisão antes de nova tentativa.",
      );
    }
    try {
      const existing = await this.queue.getJob(run.processingRunId);
      if (!existing) {
        await this.queue.add("process-chunks", { processingRunId: run.processingRunId }, {
          jobId: run.processingRunId,
          attempts: 3,
          backoff: { type: "exponential", delay: 1500 },
          removeOnComplete: { age: 86400, count: 500 },
          removeOnFail: { age: 604800, count: 500 },
        });
      }
    } catch {
      await this.chunking.markQueueFailure(run.processingRunId);
      throw new InternalServerErrorException("Não foi possível enfileirar o chunking automático.");
    }
    return run;
  }

}
