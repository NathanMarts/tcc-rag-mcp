import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import { embeddingModelIdentity, V0_VECTOR_DIMENSIONS } from "../embeddings/embedding-model-identity.js";
import {
  type SemanticSearchHit,
  type SearchPageReference,
  validateSourceSpans,
} from "./semantic-search.service.js";

const MAX_RESULTS = 20;
const MAX_QUERY_CHARACTERS = 2000;

interface EligibleRun {
  processingRunId: string;
  extractionRunId: string;
  documentId: string;
  title: string;
  originalFilename: string;
  sourceUrl: string | null;
  pageCount?: number;
}

interface RankedChunk {
  chunkId: string;
  processingRunId: string;
  chunkIndex: number;
  content: string;
  distance: number;
}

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

export interface CorpusSearchResponse {
  query: string;
  searchedDocuments: number;
  results: SemanticSearchHit[];
}

/**
 * Corpus-wide retrieval. Select one eligible active version per document, then
 * pin those processing IDs for a single global pgvector ranking.
 *
 * This is deliberately independent of the legacy, explicit ProcessingRun
 * search: experiments may still query a historical version by its UUID.
 */
@Injectable()
export class CorpusSearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
  ) {}


  /**
   * Active, fully indexed versions only. This is shared by semantic search and
   * the free metadata discovery tool, so their corpus boundaries cannot diverge.
   */
  private async resolveActiveCorpus(): Promise<{
    modelId: string;
    active: EligibleRun[];
  } | null> {
    if (this.embeddings.model.dimensions !== V0_VECTOR_DIMENSIONS) {
      throw new BadRequestException("A busca V0 exige embeddings de 1536 dimensões.");
    }
    const modelIdentity = embeddingModelIdentity(this.embeddings.model);
    const model = await this.prisma.embeddingModel.findUnique({
      where: {
        provider_modelName_dimensions_configHash: {
          provider: modelIdentity.provider,
          modelName: modelIdentity.modelName,
          dimensions: modelIdentity.dimensions,
          configHash: modelIdentity.configHash,
        },
      },
      select: { id: true },
    });
    if (!model) return null;

    // Resolve the selected versions before embedding the question. Incomplete
    // or incompatible indexes never enter the visible corpus.
    const active = await this.prisma.$queryRaw<EligibleRun[]>`
      SELECT d.id::text AS "documentId",
             d.title,
             d.original_filename AS "originalFilename",
             d.source_url AS "sourceUrl",
             (SELECT COUNT(*)::integer FROM pages AS p WHERE p.extraction_run_id = er.id) AS "pageCount",
             pr.id::text AS "processingRunId",
             er.id::text AS "extractionRunId"
      FROM documents AS d
      JOIN processing_runs AS pr ON pr.id = d.active_processing_run_id
      JOIN extraction_runs AS er ON er.id = pr.extraction_run_id
      WHERE er.document_id = d.id
        AND pr.status = 'READY'
        AND er.status = 'READY'
        AND EXISTS (
          SELECT 1 FROM chunks AS c WHERE c.processing_run_id = pr.id
        )
        AND NOT EXISTS (
          SELECT 1
          FROM chunks AS c
          WHERE c.processing_run_id = pr.id
            AND NOT EXISTS (
              SELECT 1 FROM chunk_embeddings AS ce
              WHERE ce.chunk_id = c.id
                AND ce.embedding_model_id = ${model.id}::uuid
            )
        )
      ORDER BY d.id
    `;
    return { modelId: model.id, active };
  }

  /**
   * Free, bounded metadata inventory for agent-side disambiguation.
   * These titles are candidates, not proof that their pages answer a question.
   */
  async listActiveDocuments() {
    const corpus = await this.resolveActiveCorpus();
    const all = corpus?.active ?? [];
    const MAX_LISTED_DOCUMENTS = 100;
    return {
      total: all.length,
      truncated: all.length > MAX_LISTED_DOCUMENTS,
      documents: all.slice(0, MAX_LISTED_DOCUMENTS).map((document) => ({
        documentId: document.documentId,
        title: document.title,
        originalFilename: document.originalFilename,
        sourceUrl: document.sourceUrl,
        pageCount: document.pageCount,
      })),
    };
  }

  async search(query: string, limit = 5): Promise<CorpusSearchResponse> {
    if (typeof query !== "string" || !query.trim() || query.length > MAX_QUERY_CHARACTERS) {
      throw new BadRequestException("A consulta deve ter entre 1 e 2000 caracteres.");
    }
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
      throw new BadRequestException("O limite deve ser um inteiro entre 1 e 20.");
    }
    const corpus = await this.resolveActiveCorpus();
    if (!corpus) return { query, searchedDocuments: 0, results: [] };
    const { active, modelId } = corpus;
    if (active.length === 0) return { query, searchedDocuments: 0, results: [] };

    const vector = await this.embeddings.embedQuery(query);
    const values = vector.map((value) => Math.fround(value));
    if (values.length !== V0_VECTOR_DIMENSIONS
      || values.some((value) => !Number.isFinite(value))
      || values.every((value) => value === 0)) {
      throw new BadRequestException("Embedding de consulta inválido para distância cosseno.");
    }

    const literal = `[${values.join(",")}]`;
    // The IDs originate exclusively from PostgreSQL. The comma-separated
    // string is bound as one parameter; no dynamic SQL identifiers are built.
    const selectedRunIds = active.map((run) => run.processingRunId).join(",");
    const rows = await this.prisma.$queryRaw<RankedChunk[]>`
      SELECT c.id::text AS "chunkId",
             c.processing_run_id::text AS "processingRunId",
             c.chunk_index AS "chunkIndex",
             c.content,
             (ce.embedding <=> ${literal}::vector(1536))::double precision AS distance
      FROM chunk_embeddings AS ce
      JOIN chunks AS c ON c.id = ce.chunk_id
      WHERE ce.embedding_model_id = ${modelId}::uuid
        AND c.processing_run_id = ANY(string_to_array(${selectedRunIds}, ',')::uuid[])
        AND (ce.embedding <=> ${literal}::vector(1536)) IS NOT NULL
      ORDER BY (ce.embedding <=> ${literal}::vector(1536)), c.id
      LIMIT ${limit}
    `;

    if (rows.length === 0) return { query, searchedDocuments: active.length, results: [] };

    const spans = await this.prisma.chunkSpan.findMany({
      where: { chunkId: { in: rows.map((row) => row.chunkId) } },
      orderBy: [{ chunkId: "asc" }, { spanIndex: "asc" }],
      select: {
        chunkId: true,
        spanIndex: true,
        pageStartOffset: true,
        pageEndOffset: true,
        chunkStartOffset: true,
        chunkEndOffset: true,
        page: { select: { id: true, number: true, content: true, extractionRunId: true } },
      },
    });
    const byChunk = new Map<string, SourceSpanRow[]>();
    for (const span of spans) {
      const group = byChunk.get(span.chunkId) ?? [];
      group.push(span);
      byChunk.set(span.chunkId, group);
    }
    const byRun = new Map(active.map((run) => [run.processingRunId, run]));
    const results = rows.map((row): SemanticSearchHit => {
      const source = byRun.get(row.processingRunId);
      if (!source) {
        throw new ConflictException("Resultado de versão não selecionada para o corpus ativo.");
      }
      const references: SearchPageReference[] = validateSourceSpans(
        row.content, source.extractionRunId, byChunk.get(row.chunkId) ?? [],
      );
      return {
        chunkId: row.chunkId,
        chunkIndex: row.chunkIndex,
        content: row.content,
        score: 1 - row.distance,
        document: {
          id: source.documentId,
          title: source.title,
          originalFilename: source.originalFilename,
          sourceUrl: source.sourceUrl,
        },
        sources: references,
      };
    });

    return { query, searchedDocuments: active.length, results };
  }
}
