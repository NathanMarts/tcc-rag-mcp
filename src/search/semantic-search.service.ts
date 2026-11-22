import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import { embeddingModelIdentity, V0_VECTOR_DIMENSIONS } from "../embeddings/embedding-model-identity.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_RESULTS = 20;

/** A contiguous, checked excerpt of the original extracted PDF page. */
export interface SearchPageReference {
  pageId: string;
  pageNumber: number;
  extractionRunId: string;
  /** Offsets are UTF-16 code units, with start inclusive and end exclusive. */
  pageStartOffset: number;
  pageEndOffset: number;
  chunkStartOffset: number;
  chunkEndOffset: number;
  excerpt: string;
}

export interface SearchDocumentReference {
  id: string;
  title: string;
  originalFilename: string;
  sourceUrl: string | null;
}

export interface SemanticSearchHit {
  chunkId: string;
  chunkIndex: number;
  content: string;
  /** Cosine similarity = 1 - cosine distance; higher is more similar. */
  score: number;
  document: SearchDocumentReference;
  /** Ordered page spans that reconstruct the entire chunk without gaps. */
  sources: SearchPageReference[];
}

interface DistanceRow {
  chunkId: string;
  chunkIndex: number;
  content: string;
  distance: number;
}

/** Prisma-selected provenance data; never constructed from a model answer. */
interface SourceSpanRow {
  chunkId: string;
  spanIndex: number;
  pageStartOffset: number;
  pageEndOffset: number;
  chunkStartOffset: number;
  chunkEndOffset: number;
  page: {
    id: string;
    number: number;
    content: string;
    extractionRunId: string;
  };
}

function assertSource(condition: boolean): void {
  if (!condition) {
    throw new ConflictException("Rastreabilidade inconsistente: referência de página inválida.");
  }
}

/**
 * A chunk can cross pages. Verify that its ordered spans reproduce exactly
 * the full text, and belong to the same extraction version.
 */
export function validateSourceSpans(
  chunkContent: string,
  expectedExtractionRunId: string,
  spans: readonly SourceSpanRow[],
): SearchPageReference[] {
  assertSource(spans.length > 0 && chunkContent.length > 0);
  let cursor = 0;
  const sources: SearchPageReference[] = [];

  for (const [index, span] of spans.entries()) {
    const { page } = span;
    assertSource(
      span.spanIndex === index
      && page.extractionRunId === expectedExtractionRunId
      && Number.isSafeInteger(page.number) && page.number >= 1
      && Number.isSafeInteger(span.pageStartOffset)
      && Number.isSafeInteger(span.pageEndOffset)
      && Number.isSafeInteger(span.chunkStartOffset)
      && Number.isSafeInteger(span.chunkEndOffset)
      && span.pageStartOffset >= 0
      && span.pageEndOffset > span.pageStartOffset
      && span.pageEndOffset <= page.content.length
      && span.chunkStartOffset === cursor
      && span.chunkEndOffset > span.chunkStartOffset
      && span.chunkEndOffset <= chunkContent.length
      && span.pageEndOffset - span.pageStartOffset === span.chunkEndOffset - span.chunkStartOffset,
    );
    const excerpt = page.content.slice(span.pageStartOffset, span.pageEndOffset);
    assertSource(excerpt === chunkContent.slice(span.chunkStartOffset, span.chunkEndOffset));
    sources.push({
      pageId: page.id,
      pageNumber: page.number,
      extractionRunId: page.extractionRunId,
      pageStartOffset: span.pageStartOffset,
      pageEndOffset: span.pageEndOffset,
      chunkStartOffset: span.chunkStartOffset,
      chunkEndOffset: span.chunkEndOffset,
      excerpt,
    });
    cursor = span.chunkEndOffset;
  }
  assertSource(cursor === chunkContent.length);
  return sources;
}

/**
 * TCC-11 first increment: exact cosine nearest neighbors scoped to a single
 * READY and fully indexed ProcessingRun. No active-version selection yet.
 * Source spans are verified against the original Page.content before returning.
 * Document-wide search and active-version selection remain future work.
 */
@Injectable()
export class SemanticSearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
  ) {}

  async search(processingRunId: string, query: string, limit = 5): Promise<SemanticSearchHit[]> {
    if (!UUID.test(processingRunId)) {
      throw new BadRequestException("Identificador de ProcessingRun inválido.");
    }
    if (typeof query !== "string" || !query.trim()) {
      throw new BadRequestException("Informe uma consulta não vazia.");
    }
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
      throw new BadRequestException(`O limite deve estar entre 1 e ${MAX_RESULTS}.`);
    }

    const run = await this.prisma.processingRun.findUnique({
      where: { id: processingRunId },
      select: {
        status: true,
        extractionRunId: true,
        extractionRun: {
          select: {
            document: {
              select: { id: true, title: true, originalFilename: true, sourceUrl: true },
            },
          },
        },
      },
    });
    if (!run) throw new NotFoundException("ProcessingRun não encontrada.");
    if (run.status !== "READY") {
      throw new ConflictException("A ProcessingRun precisa estar READY.");
    }

    const model = this.embeddings.model;
    if (model.dimensions !== V0_VECTOR_DIMENSIONS) {
      throw new BadRequestException("A busca V0 exige embeddings de 1536 dimensões.");
    }
    const identity = embeddingModelIdentity(model);
    const stored = await this.prisma.embeddingModel.findUnique({
      where: {
        provider_modelName_dimensions_configHash: {
          provider: identity.provider,
          modelName: identity.modelName,
          dimensions: identity.dimensions,
          configHash: identity.configHash,
        },
      },
      select: { id: true },
    });
    const chunkCount = await this.prisma.chunk.count({ where: { processingRunId } });
    const indexedCount = stored
      ? await this.prisma.chunkEmbedding.count({
          where: { embeddingModelId: stored.id, chunk: { processingRunId } },
        })
      : 0;
    if (chunkCount === 0 || indexedCount !== chunkCount || !stored) {
      // Do not spend query embedding tokens on a partially indexed run.
      throw new ConflictException("A versão precisa estar completamente indexada com o modelo solicitado.");
    }

    const queryVector = await this.embeddings.embedQuery(query);
    const values = queryVector.map((value) => Math.fround(value));
    if (values.some((value) => !Number.isFinite(value))
      || values.every((value) => value === 0)) {
      throw new BadRequestException("Embedding de consulta inválido para distância cosseno.");
    }

    // Prisma doesn't map Unsupported(vector) in the client; use parameterized
    // raw SQL, an explicit vector cast, and the pgvector cosine operator.
    const literal = `[${values.join(",")}]`;
    const rows = await this.prisma.$queryRaw<DistanceRow[]>`
      SELECT c.id::text AS "chunkId",
             c.chunk_index AS "chunkIndex",
             c.content,
             (ce.embedding <=> ${literal}::vector(1536))::double precision AS distance
      FROM chunk_embeddings AS ce
      JOIN chunks AS c ON c.id = ce.chunk_id
      WHERE ce.embedding_model_id = ${stored.id}::uuid
        AND c.processing_run_id = ${processingRunId}::uuid
        AND (ce.embedding <=> ${literal}::vector(1536)) IS NOT NULL
      ORDER BY ce.embedding <=> ${literal}::vector(1536), c.chunk_index
      LIMIT ${limit}
    `;

    if (rows.length === 0) return [];

    const provenance = await this.prisma.chunkSpan.findMany({
      where: { chunkId: { in: rows.map((row) => row.chunkId) } },
      orderBy: [{ chunkId: "asc" }, { spanIndex: "asc" }],
      select: {
        chunkId: true,
        spanIndex: true,
        pageStartOffset: true,
        pageEndOffset: true,
        chunkStartOffset: true,
        chunkEndOffset: true,
        page: {
          select: { id: true, number: true, content: true, extractionRunId: true },
        },
      },
    });
    const byChunk = new Map<string, SourceSpanRow[]>();
    for (const span of provenance) {
      const group = byChunk.get(span.chunkId) ?? [];
      group.push(span);
      byChunk.set(span.chunkId, group);
    }

    return rows.map(({ chunkId, chunkIndex, content, distance }) => ({
      chunkId,
      chunkIndex,
      content,
      score: 1 - distance,
      document: run.extractionRun.document,
      sources: validateSourceSpans(content, run.extractionRunId, byChunk.get(chunkId) ?? []),
    }));
  }
}
