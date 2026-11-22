import { Module } from "@nestjs/common";
import { QueueModule } from "../queue/queue.module.js";
import { ExtractionController } from "./extraction.controller.js";
import { ExtractionService } from "./extraction.service.js";

@Module({
  imports: [QueueModule],
  controllers: [ExtractionController],
  providers: [ExtractionService],
  exports: [ExtractionService],
})
export class ExtractionModule {}
