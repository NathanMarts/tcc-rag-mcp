import { Controller, Get, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { EmbeddingQueueService } from "./embedding-queue.service.js";

@Controller("processings/:processingRunId/embeddings")
export class EmbeddingController {
  constructor(private readonly queue: EmbeddingQueueService) {}

  @Post()
  enqueue(@Param("processingRunId", new ParseUUIDPipe()) processingRunId: string) {
    return this.queue.enqueue(processingRunId);
  }

  @Get()
  status(@Param("processingRunId", new ParseUUIDPipe()) processingRunId: string) {
    return this.queue.status(processingRunId);
  }
}
