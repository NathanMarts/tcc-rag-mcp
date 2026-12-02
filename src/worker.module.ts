import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { ExtractionProcessor } from "./extraction/extraction.processor.js";
import { PdfTextExtractor } from "./extraction/pdf-text-extractor.js";
import { QueueModule } from "./queue/queue.module.js";
import { ChunkingProcessor } from "./chunking/chunking.processor.js";
import { ChunkingService } from "./chunking/chunking.service.js";
import { CHUNKING_STRATEGY } from "./chunking/chunking-strategy.token.js";
import { RecursiveCharacterChunkingStrategy } from "./chunking/recursive-character-chunking.strategy.js";
import { ChunkingQueueService } from "./chunking/chunking-queue.service.js";
import { EmbeddingQueueService } from "./embeddings/embedding-queue.service.js";
import { DocumentActivationService } from "./documents/document-activation.service.js";
import { EmbeddingsWorkerModule } from "./embeddings/embeddings-worker.module.js";

@Module({
  imports: [DatabaseModule, QueueModule, EmbeddingsWorkerModule],
  providers: [
    ExtractionProcessor, PdfTextExtractor, ChunkingProcessor,
    { provide: CHUNKING_STRATEGY, useClass: RecursiveCharacterChunkingStrategy },
    ChunkingService,
    ChunkingQueueService, EmbeddingQueueService, DocumentActivationService,
  ],
})
export class WorkerModule {}
