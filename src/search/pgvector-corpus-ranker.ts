import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import { V0_VECTOR_DIMENSIONS } from "../embeddings/embedding-model-identity.js";
import type { CorpusRanker, CorpusRankedChunk, CorpusRankingInput } from "./corpus-ranker.js";

interface DistanceRow {
  chunkId: string;
  processingRunId: string;
  chunkIndex: number;
  content: string;
  distance: number;
}

/** V0 cosine ranking, without page assembly or MCP concerns. */
@Injectable()
export class PgvectorCorpusRanker implements CorpusRanker {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
  ) {}

  async rank({ query, limit, modelId, processingRunIds }: CorpusRankingInput): Promise<CorpusRankedChunk[]> {
    if (processingRunIds.length === 0) return [];

    const vector = await this.embeddings.embedQuery(query);
    const values = vector.map((value) => Math.fround(value));
    if (values.length !== V0_VECTOR_DIMENSIONS
      || values.some((value) => !Number.isFinite(value))
      || values.every((value) => value === 0)) {
      throw new BadRequestException("Embedding de consulta inválido para distância cosseno.");
    }

    const literal = `[${values.join(",")}]`;
    // IDs originate from PostgreSQL. Bind them as one SQL parameter.
    const selectedRunIds = processingRunIds.join(",");
    const rows = await this.prisma.$queryRaw<DistanceRow[]>`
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

    return rows.map(({ distance, ...row }) => ({ ...row, score: 1 - distance }));
  }
}
