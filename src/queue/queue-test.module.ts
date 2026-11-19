import { Module } from "@nestjs/common";
import { QueueModule } from "./queue.module.js";
import { QueueTestController } from "./queue-test.controller.js";

@Module({
  imports: [QueueModule],
  controllers: [QueueTestController],
})
export class QueueTestModule {}
