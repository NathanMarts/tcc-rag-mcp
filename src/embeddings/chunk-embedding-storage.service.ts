import { createHash, randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import type { EmbeddingModelDescriptor, EmbeddingVector } from "./embedding-provider.js";

export interface ChunkEmbeddingInput {
  readonly chunkId: string;
  readonly vector: EmbeddingVector;
}

const STORAGE_DIMENSIONS = 1536;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pgVectorLiteral(vector: EmbeddingVector): string {
  // All values have been checked before this conversion. pgvector stores float32.
  return `[${vector.map((value) => Math.fround(value)).join(",")}]`;
}

/**
 * Persistence-only increment (TCC-10): stores a COMPLETE set of embeddings for
 * an existing READY ProcessingRun, without calling an external embedding API.
 *
 * The Prisma schema uses Unsupported("vector(1536)"), so vector writes use
 * parameterized SQL, while metadata and constraints use the Prisma Client.
 */
@Injectable()
export class ChunkEmbeddingStorageService {
  constructor(private readonly prisma: PrismaService) {}

  async saveRun(
    processingRunId: string,
    model: EmbeddingModelDescriptor,
    entries: readonly ChunkEmbeddingInput[],
  ) {
    if (!UUID.test(processingRunId)) {
      throw new BadRequestException("Identificador de ProcessingRun inválido.");
    }
    if (!model || !model.provider?.trim() || !model.modelName?.trim()
      || model.dimensions !== STORAGE_DIMENSIONS) {
      throw new BadRequestException("O armazenamento V0 exige modelo identificado com 1536 dimensões.");
    }
    if (!Array.isArray(entries) || entries.length === 0) {
      throw new BadRequestException("É necessário fornecer embeddings para todos os chunks.");
    }

    const seen = new Set<string>();
    for (const entry of entries) {
      if (!entry || typeof entry.chunkId !== "string" || !UUID.test(entry.chunkId)
        || seen.has(entry.chunkId)) {
        throw new BadRequestException("Os identificadores dos chunks devem ser UUIDs únicos.");
      }
      seen.add(entry.chunkId);
      if (!Array.isArray(entry.vector) || entry.vector.length !== STORAGE_DIMENSIONS
        || !entry.vector.every((value: unknown) =>
          typeof value === "number" && Number.isFinite(value) && Number.isFinite(Math.fround(value)))) {
        throw new BadRequestException("Embedding inválido: esperados 1536 números finitos compatíveis com float32.");
      }
    }

    const provider = model.provider.trim();
    const modelName = model.modelName.trim();
    // Stable serialization of the configuration affecting vector representation.
    // No authentication information enters this metadata or its hash.
    const config = {
      provider,
      model: modelName,
      dimensions: STORAGE_DIMENSIONS,
      encoding_format: "float",
    };
    const configHash = createHash("sha256").update(JSON.stringify(config)).digest("hex");

    return this.prisma.$transaction(async (tx) => {
      // Serialize concurrent writes for the same processing version.
      await tx.$queryRaw`
        SELECT id FROM processing_runs
        WHERE id = ${processingRunId}::uuid FOR UPDATE
      `;

      const run = await tx.processingRun.findUnique({
        where: { id: processingRunId },
        select: { status: true },
      });
      if (!run) throw new NotFoundException("ProcessingRun não encontrada.");
      if (run.status !== "READY") {
        throw new ConflictException("A ProcessingRun precisa estar READY antes de armazenar embeddings.");
      }

      const chunks = await tx.chunk.findMany({
        where: { processingRunId },
        select: { id: true },
      });
      const ids = new Set(chunks.map((chunk) => chunk.id));
      if (chunks.length === 0 || chunks.length !== entries.length
        || entries.some((entry) => !ids.has(entry.chunkId))) {
        throw new BadRequestException("Os embeddings devem corresponder exatamente a todos os chunks desta ProcessingRun.");
      }

      const embeddingModel = await tx.embeddingModel.upsert({
        where: {
          provider_modelName_dimensions_configHash: {
            provider, modelName, dimensions: STORAGE_DIMENSIONS, configHash,
          },
        },
        update: {},
        create: {
          provider, modelName, dimensions: STORAGE_DIMENSIONS, configHash, config,
        },
      });

      const existing = await tx.chunkEmbedding.count({
        where: {
          embeddingModelId: embeddingModel.id,
          chunkId: { in: chunks.map((chunk) => chunk.id) },
        },
      });
      if (existing > 0) {
        throw new ConflictException("Esta versão já possui embeddings para o modelo informado; não sobrescrever.");
      }

      for (const entry of entries) {
        const literal = pgVectorLiteral(entry.vector);
        // Prisma doesn't support Unsupported(vector) in normal create().
        // Parameters are bound by Prisma, never concatenated into SQL.
        await tx.$executeRaw`
          INSERT INTO chunk_embeddings (id, chunk_id, embedding_model_id, embedding, created_at)
          VALUES (${randomUUID()}::uuid, ${entry.chunkId}::uuid,
            ${embeddingModel.id}::uuid, ${literal}::vector(1536), NOW())
        `;
      }

      return {
        processingRunId,
        embeddingModelId: embeddingModel.id,
        configHash,
        storedCount: entries.length,
      };
    }, { maxWait: 30_000, timeout: 120_000 });
  }
}
