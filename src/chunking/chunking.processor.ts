import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import type { Job } from "bullmq";
import { CHUNKING_QUEUE } from "../queue/queue.module.js";
import { ChunkingService } from "./chunking.service.js";
import type { ChunkingJob } from "./chunking-queue.service.js";

@Injectable()
@Processor(CHUNKING_QUEUE, { concurrency: 1 })
export class ChunkingProcessor extends WorkerHost {
  constructor(private readonly chunking: ChunkingService) { super(); }

  override process(job: Job<ChunkingJob>) {
    if (job.name !== "process-chunks") throw new Error(`Job desconhecido: ${job.name}`);
    return this.chunking.execute(job.data.processingRunId);
  }
}
