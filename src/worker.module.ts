import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { ExtractionProcessor } from "./extraction/extraction.processor.js";
import { PdfTextExtractor } from "./extraction/pdf-text-extractor.js";
import { QueueModule } from "./queue/queue.module.js";

@Module({
  imports: [DatabaseModule, QueueModule],
  providers: [ExtractionProcessor, PdfTextExtractor],
})
export class WorkerModule {}
