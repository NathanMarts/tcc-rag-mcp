import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import {
  RecursiveCharacterChunkingStrategy,
  type ChunkingOptions,
} from "./recursive-character-chunking.strategy.js";

export const CHUNKING_STRATEGY_NAME = "recursive-character";
export const CHUNKING_STRATEGY_VERSION = "1";

@Injectable()
export class ChunkingService {
  private readonly strategy = new RecursiveCharacterChunkingStrategy();

  constructor(private readonly prisma: PrismaService) {}

  private validate(options: ChunkingOptions): void {
    try {
      this.strategy.split([], options);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Configuração inválida");
    }
  }

  private async loadExtraction(extractionRunId: string) {
    const extraction = await this.prisma.extractionRun.findUnique({
      where: { id: extractionRunId },
      include: { pages: { orderBy: { number: "asc" } } },
    });
    if (!extraction) throw new NotFoundException("ExtractionRun não encontrada.");
    if (extraction.status !== "READY") {
      throw new ConflictException("A extração precisa estar READY para gerar chunks.");
    }
    if (!extraction.pages.length || extraction.pages.every((page) => !page.content.length)) {
      throw new BadRequestException("A extração não contém texto para gerar chunks.");
    }
    return extraction;
  }

  private createRun(extractionRunId: string, options: ChunkingOptions, status: "QUEUED" | "PROCESSING") {
    return this.prisma.processingRun.create({
      data: {
        extractionRunId,
        status,
        startedAt: status === "PROCESSING" ? new Date() : null,
        chunkingStrategy: CHUNKING_STRATEGY_NAME,
        strategyVersion: CHUNKING_STRATEGY_VERSION,
        chunkSize: options.chunkSize,
        chunkOverlap: options.chunkOverlap,
        chunkUnit: options.unit,
        chunkingOptions: { originalPageOffsets: "UTF-16", separatorsVersion: 1 },
      },
    });
  }

  /** Creates a queued, versioned run without doing CPU/DB-intensive chunking. */
  async prepare(extractionRunId: string, options: ChunkingOptions) {
    this.validate(options);
    await this.loadExtraction(extractionRunId);
    const run = await this.createRun(extractionRunId, options, "QUEUED");
    return { processingRunId: run.id, extractionRunId, status: "QUEUED" as const };
  }

  /** Keep the synchronous API for integration tests and future batch use. */
  async process(extractionRunId: string, options: ChunkingOptions) {
    const run = await this.prepare(extractionRunId, options);
    return this.execute(run.processingRunId);
  }

  /**
   * Worker entry point: atomically claim a queued run, persist chunks and spans
   * transactionally, and publish READY only if all writes succeed.
   * Only one execution may claim a QUEUED run.
   */
  async execute(processingRunId: string) {
    const run = await this.prisma.processingRun.findUnique({
      where: { id: processingRunId },
    });
    if (!run) throw new NotFoundException("ProcessingRun não encontrada.");
    if (run.status === "READY") {
      const chunkCount = await this.prisma.chunk.count({ where: { processingRunId } });
      return { processingRunId, extractionRunId: run.extractionRunId, status: "READY" as const, chunkCount };
    }

    const claimed = await this.prisma.processingRun.updateMany({
      where: { id: processingRunId, status: { in: ["QUEUED", "FAILED"] } },
      data: { status: "PROCESSING", startedAt: new Date(), finishedAt: null, errorMessage: null },
    });
    if (claimed.count !== 1) {
      throw new ConflictException("Processamento já está em execução ou não pode ser retomado.");
    }

    try {
      const extraction = await this.loadExtraction(run.extractionRunId);
      const options: ChunkingOptions = {
        chunkSize: run.chunkSize,
        chunkOverlap: run.chunkOverlap,
        unit: "CHARACTER",
      };
      const drafts = this.strategy.split(
        extraction.pages.map(({ id, number, content }) => ({ id, number, content })),
        options,
      );

      await this.prisma.$transaction(async (tx) => {
        // Retried runs are safe: no partially committed chunks survive a failed transaction.
        for (const draft of drafts) {
          await tx.chunk.create({
            data: {
              processingRunId: run.id,
              chunkIndex: draft.chunkIndex,
              content: draft.content,
              spans: {
                create: draft.spans.map((span, spanIndex) => ({
                  pageId: span.pageId,
                  spanIndex,
                  pageStartOffset: span.pageStartOffset,
                  pageEndOffset: span.pageEndOffset,
                  chunkStartOffset: span.chunkStartOffset,
                  chunkEndOffset: span.chunkEndOffset,
                })),
              },
            },
          });
        }
        await tx.processingRun.update({
          where: { id: run.id },
          data: { status: "READY", finishedAt: new Date() },
        });
      }, { timeout: 120_000 });

      return { processingRunId, extractionRunId: run.extractionRunId, status: "READY" as const, chunkCount: drafts.length };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.processingRun.updateMany({
        where: { id: processingRunId, status: "PROCESSING" },
        data: { status: "FAILED", finishedAt: new Date(), errorMessage: message.slice(0, 2000) },
      });
      throw error;
    }
  }

  async markQueueFailure(processingRunId: string) {
    await this.prisma.processingRun.updateMany({
      where: { id: processingRunId, status: "QUEUED" },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        errorMessage: "Não foi possível publicar job na fila.",
      },
    });
  }

  async get(processingRunId: string) {
    const run = await this.prisma.processingRun.findUnique({
      where: { id: processingRunId },
      include: {
        chunks: {
          orderBy: { chunkIndex: "asc" },
          include: {
            spans: {
              orderBy: { spanIndex: "asc" },
              include: { page: { select: { number: true, extractionRunId: true } } },
            },
          },
        },
      },
    });
    if (!run) throw new NotFoundException("ProcessingRun não encontrada.");
    return run;
  }
}
