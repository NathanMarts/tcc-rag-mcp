import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import type { Queue } from "bullmq";
import { PrismaService } from "../database/prisma.service.js";
import { DOCUMENT_EXTRACTION_QUEUE } from "../queue/queue.module.js";
import { PDF_EXTRACTOR_NAME, PDF_EXTRACTOR_VERSION } from "./pdf-text-extractor.js";

export interface ExtractDocumentJob { extractionRunId: string; }

@Injectable()
export class ExtractionService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(DOCUMENT_EXTRACTION_QUEUE)
    private readonly queue: Queue<ExtractDocumentJob>,
  ) {}

  async enqueue(documentId: string, options: { automatic?: boolean } = {}) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true },
    });
    if (!document) throw new NotFoundException("Documento não encontrado.");

    const run = await this.prisma.extractionRun.create({
      data: {
        documentId,
        status: "QUEUED",
        extractorName: PDF_EXTRACTOR_NAME,
        extractorVersion: PDF_EXTRACTOR_VERSION,
        options: { textLayerOnly: true, maxPages: 500, automaticPipeline: options.automatic === true },
      },
    });

    try {
      await this.queue.add(
        "extract-document",
        { extractionRunId: run.id },
        {
          jobId: run.id,
          attempts: 3,
          backoff: { type: "exponential", delay: 1500 },
          removeOnComplete: { age: 86400, count: 500 },
          removeOnFail: { age: 604800, count: 500 },
        },
      );
    } catch {
      await this.prisma.extractionRun.update({
        where: { id: run.id },
        data: { status: "FAILED", errorMessage: "Falha ao publicar job no Redis", finishedAt: new Date() },
      });
      throw new InternalServerErrorException("Não foi possível enfileirar a extração.");
    }

    return { extractionRunId: run.id, documentId, status: "QUEUED" };
  }

  async get(documentId: string, extractionRunId: string) {
    const run = await this.prisma.extractionRun.findFirst({
      where: { id: extractionRunId, documentId },
      include: {
        pages: { orderBy: { number: "asc" }, select: { number: true, content: true, contentHash: true } },
      },
    });
    if (!run) throw new NotFoundException("Extração não encontrada para este documento.");
    return run;
  }
}
