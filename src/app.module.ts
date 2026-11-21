import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health.controller.js";
import { DocumentsModule } from "./documents/documents.module.js";
import { QueueTestModule } from "./queue/queue-test.module.js";
import { ExtractionModule } from "./extraction/extraction.module.js";
import { ChunkingModule } from "./chunking/chunking.module.js";
import { EmbeddingsApiModule } from "./embeddings/embeddings-api.module.js";

@Module({
  imports: [DatabaseModule, DocumentsModule, QueueTestModule, ExtractionModule, ChunkingModule, EmbeddingsApiModule],
  controllers: [HealthController],
})
export class AppModule {}
