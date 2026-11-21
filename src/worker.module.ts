import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { ExtractionProcessor } from "./extraction/extraction.processor.js";
import { PdfTextExtractor } from "./extraction/pdf-text-extractor.js";
import { QueueModule } from "./queue/queue.module.js";
import { ChunkingProcessor } from "./chunking/chunking.processor.js";
import { ChunkingService } from "./chunking/chunking.service.js";
import { EmbeddingsWorkerModule } from "./embeddings/embeddings-worker.module.js";

@Module({
  imports: [DatabaseModule, QueueModule, EmbeddingsWorkerModule],
  providers: [ExtractionProcessor, PdfTextExtractor, ChunkingProcessor, ChunkingService],
})
export class WorkerModule {}
