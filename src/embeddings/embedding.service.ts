import { Inject, Injectable } from "@nestjs/common";
import type { EmbeddingModelDescriptor, EmbeddingProvider, EmbeddingVector } from "./embedding-provider.js";
import { EMBEDDING_PROVIDER } from "./embedding-provider.token.js";

/**
 * Application-level validation, independent of OpenAI, queues and persistence.
 * Reject malformed provider responses before writing them to pgvector.
 */
@Injectable()
export class EmbeddingService {
  constructor(@Inject(EMBEDDING_PROVIDER) private readonly provider: EmbeddingProvider) {
    this.validateModel(provider.model);
  }

  get model(): EmbeddingModelDescriptor {
    return this.provider.model;
  }

  async embedDocuments(texts: readonly string[]): Promise<readonly EmbeddingVector[]> {
    if (texts.length === 0) {
      throw new Error("O lote de documentos não pode estar vazio.");
    }
    texts.forEach((text, index) => this.validateText(text, `Documento ${index}`));

    const vectors = await this.provider.embedDocuments(texts);
    if (!Array.isArray(vectors) || vectors.length !== texts.length) {
      throw new Error("O provedor retornou uma quantidade incorreta de embeddings.");
    }
    vectors.forEach((vector, index) => this.validateVector(vector, `Documento ${index}`));
    return vectors;
  }

  async embedQuery(text: string): Promise<EmbeddingVector> {
    this.validateText(text, "Consulta");
    const vector = await this.provider.embedQuery(text);
    this.validateVector(vector, "Consulta");
    return vector;
  }

  private validateModel(model: EmbeddingModelDescriptor): void {
    if (!model || !model.provider?.trim() || !model.modelName?.trim()
      || !Number.isSafeInteger(model.dimensions) || model.dimensions < 1) {
      throw new Error("Configuração de modelo de embeddings inválida.");
    }
  }

  private validateText(text: string, description: string): void {
    if (typeof text !== "string" || !text.trim()) {
      throw new Error(`${description} precisa conter texto não vazio.`);
    }
  }

  private validateVector(vector: EmbeddingVector, description: string): void {
    if (!Array.isArray(vector) || vector.length !== this.provider.model.dimensions
      || !vector.every((value) => typeof value === "number" && Number.isFinite(value))) {
      throw new Error(`${description}: embedding inválido; esperado vetor numérico finito de ${this.provider.model.dimensions} dimensões.`);
    }
  }
}
