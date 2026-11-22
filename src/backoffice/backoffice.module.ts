import { Module } from "@nestjs/common";
import { QueueModule } from "../queue/queue.module.js";
import { BackofficeController } from "./backoffice.controller.js";
import { BackofficeService } from "./backoffice.service.js";

@Module({
  imports: [QueueModule],
  controllers: [BackofficeController],
  providers: [BackofficeService],
})
export class BackofficeModule {}
