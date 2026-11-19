import { Module } from "@nestjs/common";
import { ChunkingController } from "./chunking.controller.js";
import { ChunkingQueueService } from "./chunking-queue.service.js";
import { ChunkingService } from "./chunking.service.js";

@Module({
  controllers: [ChunkingController],
  providers: [ChunkingQueueService, ChunkingService],
})
export class ChunkingModule {}
