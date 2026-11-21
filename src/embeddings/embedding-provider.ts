/**
 * Technology-independent contract for vectorizing document chunks and queries.
 *
 * An embedding model is identified by provider, model name and dimensions.
 * Persistence of model configuration and vectors is a separate concern.
 */
export interface EmbeddingModelDescriptor {
  readonly provider: string;
  readonly modelName: string;
  readonly dimensions: number;
}

export type EmbeddingVector = readonly number[];

export interface EmbeddingProvider {
  readonly model: EmbeddingModelDescriptor;

  /** One vector per input text, in the same order as the input. */
  embedDocuments(texts: readonly string[]): Promise<readonly EmbeddingVector[]>;

  /** One vector for a user search query. */
  embedQuery(text: string): Promise<EmbeddingVector>;
}

/** Initial V0 model selected in ADR-006. */
export const V0_EMBEDDING_MODEL: Readonly<EmbeddingModelDescriptor> = Object.freeze({
  provider: "openai",
  modelName: "text-embedding-3-small",
  dimensions: 1536,
});
