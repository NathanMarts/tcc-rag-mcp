import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health.controller.js";
import { DocumentsModule } from "./documents/documents.module.js";

@Module({
  imports: [DatabaseModule, DocumentsModule],
  controllers: [HealthController],
})
export class AppModule {}
