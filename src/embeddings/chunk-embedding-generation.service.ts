import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { ChunkEmbeddingStorageService } from "./chunk-embedding-storage.service.js";
import { EmbeddingService } from "./embedding.service.js";
import { embeddingModelIdentity, V0_VECTOR_DIMENSIONS } from "./embedding-model-identity.js";

const MAX_EMBEDDING_BATCH = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Coordinates embedding generation for a completed chunking run.
 *
 * Does not publish jobs or instantiate an OpenAI client. Those belong to the
 * worker/queue integration, allowing fully offline tests here.
 */
@Injectable()
export class ChunkEmbeddingGenerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
    private readonly storage: ChunkEmbeddingStorageService,
  ) {}

  async generate(processingRunId: string) {
    if (!UUID.test(processingRunId)) {
      throw new BadRequestException("ProcessingRun inválida.");
    }
    const run = await this.prisma.processingRun.findUnique({
      where: { id: processingRunId },
      select: { status: true },
    });
    if (!run) throw new NotFoundException("ProcessingRun não encontrada.");
    if (run.status !== "READY") {
      throw new ConflictException("O chunking precisa estar READY antes da indexação.");
    }

    const chunks = await this.prisma.chunk.findMany({
      where: { processingRunId },
      orderBy: { chunkIndex: "asc" },
      select: { id: true, content: true },
    });
    if (!chunks.length || chunks.some((chunk) => !chunk.content.trim())) {
      throw new BadRequestException("A execução deve conter chunks de texto não vazios.");
    }

    const model = this.embeddings.model;
    if (model.dimensions !== V0_VECTOR_DIMENSIONS) {
      throw new BadRequestException("A indexação V0 exige embeddings de 1536 dimensões.");
    }
    const identity = embeddingModelIdentity(model);
    const storedModel = await this.prisma.embeddingModel.findUnique({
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
    if (storedModel) {
      const existing = await this.prisma.chunkEmbedding.count({
        where: {
          embeddingModelId: storedModel.id,
          chunkId: { in: chunks.map((chunk) => chunk.id) },
        },
      });
      if (existing === chunks.length) {
        return {
          processingRunId,
          embeddingModelId: storedModel.id,
          configHash: identity.configHash,
          storedCount: existing,
          reused: true,
        };
      }
      if (existing > 0) {
        throw new ConflictException("Indexação parcial existente: revisão necessária antes de gerar novos vetores.");
      }
    }

    // Generate in small API-sized batches and persist only after EVERY response
    // has passed the EmbeddingService's length/dimension checks.
    const entries: Array<{ chunkId: string; vector: readonly number[] }> = [];
    for (let offset = 0; offset < chunks.length; offset += MAX_EMBEDDING_BATCH) {
      const batch = chunks.slice(offset, offset + MAX_EMBEDDING_BATCH);
      const vectors = await this.embeddings.embedDocuments(batch.map((chunk) => chunk.content));
      for (let i = 0; i < batch.length; i++) {
        entries.push({ chunkId: batch[i].id, vector: vectors[i] });
      }
    }
    const saved = await this.storage.saveRun(processingRunId, model, entries);
    return { ...saved, reused: false };
  }
}
