import { Module } from "@nestjs/common";
import { ChunkingController } from "./chunking.controller.js";
import { ChunkingQueueService } from "./chunking-queue.service.js";
import { ChunkingService } from "./chunking.service.js";
import { CHUNKING_STRATEGY } from "./chunking-strategy.token.js";
import { RecursiveCharacterChunkingStrategy } from "./recursive-character-chunking.strategy.js";

@Module({
  controllers: [ChunkingController],
  providers: [
    ChunkingQueueService,
    { provide: CHUNKING_STRATEGY, useClass: RecursiveCharacterChunkingStrategy },
    ChunkingService,
  ],
})
export class ChunkingModule {}
