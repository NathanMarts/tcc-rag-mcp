import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { ExtractionTestProcessor } from "./extraction/extraction-test.processor.js";
import { QueueModule } from "./queue/queue.module.js";

@Module({
  imports: [DatabaseModule, QueueModule],
  providers: [ExtractionTestProcessor],
})
export class WorkerModule {}
