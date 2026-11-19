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

  /**
   * Persists a new, versioned ProcessingRun based on immutable pages of a READY ExtractionRun.
   * This increment is synchronous, with transactionally consistent chunk/span publication.
   * Queue-driven orchestration will be introduced in a separate increment.
   */
  async process(extractionRunId: string, options: ChunkingOptions) {
    // Validate config before touching the DB, using the strategy's own contract.
    try {
      this.strategy.split([], options);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Configuração inválida");
    }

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

    const drafts = this.strategy.split(
      extraction.pages.map(({ id, number, content }) => ({ id, number, content })),
      options,
    );

    // Each call is an independent processing version; a failed run never becomes READY.
    const run = await this.prisma.processingRun.create({
      data: {
        extractionRunId,
        status: "PROCESSING",
        startedAt: new Date(),
        chunkingStrategy: CHUNKING_STRATEGY_NAME,
        strategyVersion: CHUNKING_STRATEGY_VERSION,
        chunkSize: options.chunkSize,
        chunkOverlap: options.chunkOverlap,
        chunkUnit: options.unit,
        chunkingOptions: { originalPageOffsets: "UTF-16", separatorsVersion: 1 },
      },
    });

    try {
      await this.prisma.$transaction(async (tx) => {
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
    } catch (error) {
      await this.prisma.processingRun.update({
        where: { id: run.id },
        data: {
          status: "FAILED",
          finishedAt: new Date(),
          errorMessage: (error instanceof Error ? error.message : String(error)).slice(0, 2000),
        },
      });
      throw error;
    }

    return { processingRunId: run.id, extractionRunId, status: "READY", chunkCount: drafts.length };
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
