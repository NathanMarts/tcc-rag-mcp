import { Module } from "@nestjs/common";
import { EmbeddingController } from "./embedding.controller.js";
import { EmbeddingQueueService } from "./embedding-queue.service.js";

@Module({
  controllers: [EmbeddingController],
  providers: [EmbeddingQueueService],
})
export class EmbeddingsApiModule {}
