import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import type { Job } from "bullmq";
import { EMBEDDING_QUEUE } from "../queue/queue.module.js";
import { ChunkEmbeddingGenerationService } from "./chunk-embedding-generation.service.js";
import type { EmbeddingJob } from "./embedding-queue.service.js";

@Injectable()
@Processor(EMBEDDING_QUEUE, { concurrency: 1 })
export class EmbeddingProcessor extends WorkerHost {
  constructor(private readonly generation: ChunkEmbeddingGenerationService) {
    super();
  }

  override process(job: Job<EmbeddingJob>) {
    if (job.name !== "generate-embeddings") {
      throw new Error(`Job desconhecido: ${job.name}`);
    }
    return this.generation.generate(job.data.processingRunId);
  }
}
