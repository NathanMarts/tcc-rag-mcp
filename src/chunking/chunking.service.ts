import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import {
  RecursiveCharacterChunkingStrategy,
  type ChunkingOptions,
  type ChunkingStrategy,
} from "./recursive-character-chunking.strategy.js";
import { CHUNKING_STRATEGY } from "./chunking-strategy.token.js";

@Injectable()
export class ChunkingService {
  // Nest injects the selected strategy. The default keeps direct service
  // construction in existing integration tests compatible.
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CHUNKING_STRATEGY)
    private readonly strategy: ChunkingStrategy = new RecursiveCharacterChunkingStrategy(),
  ) {}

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
        chunkingStrategy: this.strategy.name,
        strategyVersion: this.strategy.version,
        chunkSize: options.chunkSize,
        chunkOverlap: options.chunkOverlap,
        chunkUnit: options.unit,
        chunkingOptions: { originalPageOffsets: "UTF-16", separatorsVersion: 1 },
      },
    });
  }

  /**
   * Automatic processing is idempotent per ExtractionRun. A row lock on the
   * extraction prevents concurrent workers from creating duplicate versions
   * (and potentially paying twice for embeddings).
   */
  async prepareAutomatic(extractionRunId: string, options: ChunkingOptions) {
    this.validate(options);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM extraction_runs WHERE id = ${extractionRunId}::uuid FOR UPDATE
      `;
      const extraction = await tx.extractionRun.findUnique({
        where: { id: extractionRunId },
        include: { pages: { select: { content: true } } },
      });
      if (!extraction) throw new NotFoundException("ExtractionRun não encontrada.");
      if (extraction.status !== "READY") {
        throw new ConflictException("A extração precisa estar READY para gerar chunks.");
      }
      if (!extraction.pages.some((page) => page.content.length > 0)) {
        throw new BadRequestException("A extração não contém texto para gerar chunks.");
      }

      const previous = await tx.processingRun.findMany({
        where: { extractionRunId },
        select: { id: true, status: true, chunkingOptions: true },
      });
      const existing = previous.find((item) => {
        const metadata = item.chunkingOptions;
        return metadata !== null && typeof metadata === "object"
          && !Array.isArray(metadata) && "automaticPipeline" in metadata
          && metadata.automaticPipeline === true;
      });
      if (existing) {
        return { extractionRunId, processingRunId: existing.id, status: existing.status };
      }

      const created = await tx.processingRun.create({
        data: {
          extractionRunId,
          status: "QUEUED",
          chunkingStrategy: this.strategy.name,
          strategyVersion: this.strategy.version,
          chunkSize: options.chunkSize,
          chunkOverlap: options.chunkOverlap,
          chunkUnit: options.unit,
          chunkingOptions: {
            automaticPipeline: true, originalPageOffsets: "UTF-16", separatorsVersion: 1,
          },
        },
      });
      return { extractionRunId, processingRunId: created.id, status: "QUEUED" as const };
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
   * A worker can resume a run left in PROCESSING after a crash.
   * Row-level locking serializes concurrent/recovered attempts; the transaction
   * either writes all chunks + READY or rolls all writes back.
   */
  async execute(processingRunId: string) {
    const initial = await this.prisma.processingRun.findUnique({
      where: { id: processingRunId },
      select: { id: true },
    });
    if (!initial) throw new NotFoundException("ProcessingRun não encontrada.");

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Serialize attempts even if BullMQ re-delivers a stalled job while
        // the previous worker is still alive. PostgreSQL releases the lock on
        // commit, rollback or connection termination.
        await tx.$queryRaw`
          SELECT id FROM processing_runs
          WHERE id = ${processingRunId}::uuid
          FOR UPDATE
        `;

        const run = await tx.processingRun.findUniqueOrThrow({
          where: { id: processingRunId },
        });

        if (run.status === "READY") {
          const chunkCount = await tx.chunk.count({ where: { processingRunId } });
          return { processingRunId, extractionRunId: run.extractionRunId, status: "READY" as const, chunkCount };
        }
        if (!["QUEUED", "FAILED", "PROCESSING"].includes(run.status)) {
          throw new ConflictException("ProcessingRun não pode ser executada neste estado.");
        }
        if (run.chunkingStrategy !== this.strategy.name
          || run.strategyVersion !== this.strategy.version
          || run.chunkUnit !== "CHARACTER") {
          throw new ConflictException("Estratégia/versão de processamento incompatível.");
        }

        await tx.processingRun.update({
          where: { id: processingRunId },
          data: { status: "PROCESSING", startedAt: new Date(), finishedAt: null, errorMessage: null },
        });

        const extraction = await tx.extractionRun.findUnique({
          where: { id: run.extractionRunId },
          include: { pages: { orderBy: { number: "asc" } } },
        });
        if (!extraction || extraction.status !== "READY") {
          throw new ConflictException("ExtractionRun não está READY.");
        }
        if (!extraction.pages.some((page) => page.content.length > 0)) {
          throw new BadRequestException("A extração não contém texto para gerar chunks.");
        }

        const drafts = this.strategy.split(
          extraction.pages.map(({ id, number, content }) => ({ id, number, content })),
          { chunkSize: run.chunkSize, chunkOverlap: run.chunkOverlap, unit: "CHARACTER" },
        );

        // A previous interrupted transaction cannot leave committed chunks.
        // If a FAILED/PROCESSING run has chunks, refuse to overwrite history.
        const existing = await tx.chunk.count({ where: { processingRunId } });
        if (existing !== 0) {
          throw new ConflictException("Execução incompleta possui chunks persistidos; revisão necessária.");
        }

        for (const draft of drafts) {
          await tx.chunk.create({
            data: {
              processingRunId,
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
          where: { id: processingRunId },
          data: { status: "READY", finishedAt: new Date(), errorMessage: null },
        });

        return { processingRunId, extractionRunId: run.extractionRunId, status: "READY" as const, chunkCount: drafts.length };
      }, { timeout: 120_000, maxWait: 120_000 });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // A concurrent retry might have completed successfully; never demote READY.
      await this.prisma.processingRun.updateMany({
        where: { id: processingRunId, status: { in: ["PROCESSING", "QUEUED", "FAILED"] } },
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
