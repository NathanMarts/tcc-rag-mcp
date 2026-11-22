import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { embeddingModelIdentity } from "../embeddings/embedding-model-identity.js";
import { V0_EMBEDDING_MODEL } from "../embeddings/embedding-provider.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface LockedDocument {
  id: string;
  activeProcessingRunId: string | null;
}

/**
 * Publication is explicit and is not triggered by chunking or embedding jobs.
 * Only the designated V0 embedding model is eligible for activation.
 */
@Injectable()
export class DocumentActivationService {
  constructor(private readonly prisma: PrismaService) {}

  async get(documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true, activeProcessingRunId: true },
    });
    if (!document) throw new NotFoundException("Documento não encontrado.");
    return { documentId: document.id, activeProcessingRunId: document.activeProcessingRunId };
  }

  async activate(documentId: string, processingRunId: unknown) {
    if (typeof processingRunId !== "string" || !UUID.test(processingRunId)) {
      throw new BadRequestException("processingRunId precisa ser um UUID válido.");
    }

    const modelIdentity = embeddingModelIdentity(V0_EMBEDDING_MODEL);

    return this.prisma.$transaction(async (tx) => {
      // Serialize competing publications for the same document without locking the entire corpus.
      const documents = await tx.$queryRaw<LockedDocument[]>`
        SELECT id::text AS id, active_processing_run_id::text AS "activeProcessingRunId"
        FROM documents WHERE id = ${documentId}::uuid FOR UPDATE
      `;
      if (documents.length === 0) throw new NotFoundException("Documento não encontrado.");

      const run = await tx.processingRun.findUnique({
        where: { id: processingRunId },
        select: {
          status: true,
          extractionRun: { select: { status: true, documentId: true } },
        },
      });
      if (!run) throw new NotFoundException("ProcessingRun não encontrada.");
      if (run.extractionRun.documentId !== documentId) {
        throw new ConflictException("A ProcessingRun não pertence ao documento informado.");
      }
      if (run.status !== "READY" || run.extractionRun.status !== "READY") {
        throw new ConflictException("Extração e processamento precisam estar READY para ativação.");
      }

      const chunkCount = await tx.chunk.count({ where: { processingRunId } });
      if (chunkCount === 0) {
        throw new ConflictException("Não é possível ativar processamento sem chunks.");
      }

      const model = await tx.embeddingModel.findUnique({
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
      const storedCount = model ? await tx.chunkEmbedding.count({
        where: { embeddingModelId: model.id, chunk: { processingRunId } },
      }) : 0;
      if (storedCount !== chunkCount) {
        throw new ConflictException("A versão precisa estar completamente indexada com o modelo V0.");
      }

      await tx.document.update({
        where: { id: documentId },
        data: { activeProcessingRunId: processingRunId },
      });
      return { documentId, activeProcessingRunId: processingRunId, chunkCount, indexed: true };
    });
  }

  /** Deactivation is explicit; the historical ProcessingRuns are preserved. */
  async deactivate(documentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const documents = await tx.$queryRaw<LockedDocument[]>`
        SELECT id::text AS id, active_processing_run_id::text AS "activeProcessingRunId"
        FROM documents WHERE id = ${documentId}::uuid FOR UPDATE
      `;
      if (documents.length === 0) throw new NotFoundException("Documento não encontrado.");
      await tx.document.update({
        where: { id: documentId },
        data: { activeProcessingRunId: null },
      });
      return { documentId, activeProcessingRunId: null };
    });
  }
}
