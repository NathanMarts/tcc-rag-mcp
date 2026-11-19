import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health.controller.js";
import { DocumentsModule } from "./documents/documents.module.js";
import { QueueTestModule } from "./queue/queue-test.module.js";
import { ExtractionModule } from "./extraction/extraction.module.js";

@Module({
  imports: [DatabaseModule, DocumentsModule, QueueTestModule, ExtractionModule],
  controllers: [HealthController],
})
export class AppModule {}
