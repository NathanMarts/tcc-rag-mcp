import { Global, Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";

export const DOCUMENT_EXTRACTION_QUEUE = "document-extraction";
export const CHUNKING_QUEUE = "document-chunking";

@Global()
@Module({
  imports: [
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST ?? "127.0.0.1",
        port: Number(process.env.REDIS_PORT ?? "6379"),
        maxRetriesPerRequest: null,
      },
    }),
    BullModule.registerQueue({ name: DOCUMENT_EXTRACTION_QUEUE }),
    BullModule.registerQueue({ name: CHUNKING_QUEUE }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
