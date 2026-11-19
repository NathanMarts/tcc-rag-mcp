import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health.controller.js";
import { DocumentsModule } from "./documents/documents.module.js";
import { QueueTestModule } from "./queue/queue-test.module.js";

@Module({
  imports: [DatabaseModule, DocumentsModule, QueueTestModule],
  controllers: [HealthController],
})
export class AppModule {}
