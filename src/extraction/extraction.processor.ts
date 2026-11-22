import { createHash } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import type { Job } from "bullmq";
import { PrismaService } from "../database/prisma.service.js";
import { DOCUMENT_EXTRACTION_QUEUE } from "../queue/queue.module.js";
import { PdfTextExtractor } from "./pdf-text-extractor.js";
import { ChunkingQueueService } from "../chunking/chunking-queue.service.js";
import type { ExtractDocumentJob } from "./extraction.service.js";

@Processor(DOCUMENT_EXTRACTION_QUEUE, { concurrency: 1 })
@Injectable()
export class ExtractionProcessor extends WorkerHost {
  private readonly logger = new Logger(ExtractionProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly extractor: PdfTextExtractor,
    private readonly chunkingQueue: ChunkingQueueService,
  ) {
    super();
  }

  override async process(job: Job<ExtractDocumentJob | { documentId: string }>): Promise<unknown> {
    if (job.name === "verify-document") {
      const { documentId } = job.data as { documentId: string };
      const document = await this.prisma.document.findUnique({
        where: { id: documentId }, select: { id: true, title: true },
      });
      if (!document) throw new Error(`Documento ${documentId} não encontrado`);
      this.logger.log(`Job ${job.id}: documento ${documentId} encontrado`);
      return { documentId: document.id, verified: true };
    }
    if (job.name !== "extract-document") throw new Error(`Job não reconhecido: ${job.name}`);

    const { extractionRunId } = job.data as ExtractDocumentJob;
    const run = await this.prisma.extractionRun.findUnique({
      where: { id: extractionRunId },
      include: { document: { select: { storageKey: true } } },
    });
    if (!run) throw new Error(`ExtractionRun ${extractionRunId} inexistente`);
    const automatic = run.options !== null && typeof run.options === "object"
      && !Array.isArray(run.options) && "automaticPipeline" in run.options
      && run.options.automaticPipeline === true;
    if (run.status === "READY") {
      if (automatic) await this.chunkingQueue.enqueueAutomatic(extractionRunId);
      return { extractionRunId, status: "READY", alreadyCompleted: true };
    }

    await this.prisma.extractionRun.update({
      where: { id: extractionRunId },
      data: { status: "PROCESSING", startedAt: new Date(), finishedAt: null, errorMessage: null },
    });

    try {
      const pages = await this.extractor.extract(run.document.storageKey);
      await this.prisma.$transaction(async (tx) => {
        // Repetir o mesmo job não produz páginas duplicadas.
        await tx.page.deleteMany({ where: { extractionRunId } });
        await tx.page.createMany({
          data: pages.map(({ number, content }) => ({
            extractionRunId,
            number,
            content,
            contentHash: createHash("sha256").update(content).digest("hex"),
          })),
        });
        await tx.extractionRun.update({
          where: { id: extractionRunId },
          data: { status: "READY", finishedAt: new Date(), errorMessage: null },
        });
      });
      this.logger.log(`Extração ${extractionRunId} concluída: ${pages.length} páginas`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.extractionRun.update({
        where: { id: extractionRunId },
        data: { status: "FAILED", finishedAt: new Date(), errorMessage: message.slice(0, 2000) },
      });
      throw error;
    }
    // Keep the extraction READY if the downstream queue fails; BullMQ retries
    // can safely resume the automatic flow using the persisted run.
    if (automatic) await this.chunkingQueue.enqueueAutomatic(extractionRunId);
    return { extractionRunId, status: "READY", automaticPipeline: automatic };
  }
}
