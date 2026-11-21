import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import { embeddingModelIdentity, V0_VECTOR_DIMENSIONS } from "../embeddings/embedding-model-identity.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_RESULTS = 20;

export interface SemanticSearchHit {
  chunkId: string;
  chunkIndex: number;
  content: string;
  /** Cosine similarity = 1 - cosine distance; higher is more similar. */
  score: number;
}

interface DistanceRow {
  chunkId: string;
  chunkIndex: number;
  content: string;
  distance: number;
}

/**
 * TCC-11 first increment: exact cosine nearest neighbors scoped to a single
 * READY and fully indexed ProcessingRun. No active-version selection yet.
 * Source citations and document-wide search belong to subsequent increments.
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
      select: { status: true },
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

    return rows.map(({ chunkId, chunkIndex, content, distance }) => ({
      chunkId, chunkIndex, content, score: 1 - distance,
    }));
  }
}
