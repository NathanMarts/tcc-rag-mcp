import { Logger } from "@nestjs/common";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import type { Job } from "bullmq";
import { PrismaService } from "../database/prisma.service.js";
import { DOCUMENT_EXTRACTION_QUEUE } from "../queue/queue.module.js";

export interface ExtractionTestJob {
  documentId: string;
}

@Processor(DOCUMENT_EXTRACTION_QUEUE)
export class ExtractionTestProcessor extends WorkerHost {
  private readonly logger = new Logger(ExtractionTestProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  override async process(job: Job<ExtractionTestJob>): Promise<{ documentId: string; verified: boolean }> {
    if (job.name !== "verify-document") {
      throw new Error(`Job desconhecido: ${job.name}`);
    }

    const document = await this.prisma.document.findUnique({
      where: { id: job.data.documentId },
      select: { id: true, title: true },
    });
    if (!document) {
      throw new Error(`Documento ${job.data.documentId} não encontrado`);
    }

    this.logger.log(`Job ${job.id}: documento ${document.id} encontrado (${document.title})`);
    return { documentId: document.id, verified: true };
  }
}
