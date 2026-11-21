import type { EmbeddingProvider, EmbeddingVector } from "./embedding-provider.js";
import { V0_EMBEDDING_MODEL } from "./embedding-provider.js";
import { OpenAIEmbeddingProvider } from "./openai-embedding.provider.js";

/** Nest injection token for the supplier-independent embedding contract. */
export const EMBEDDING_PROVIDER = Symbol("EMBEDDING_PROVIDER");

/**
 * Avoid requiring an OpenAI key merely to start the worker.
 * A missing key fails explicitly when an embedding job actually runs.
 */
export class LazyOpenAIEmbeddingProvider implements EmbeddingProvider {
  readonly model = V0_EMBEDDING_MODEL;
  private delegate?: OpenAIEmbeddingProvider;

  private get client(): OpenAIEmbeddingProvider {
    this.delegate ??= new OpenAIEmbeddingProvider();
    return this.delegate;
  }

  embedDocuments(texts: readonly string[]): Promise<readonly EmbeddingVector[]> {
    return this.client.embedDocuments(texts);
  }

  embedQuery(text: string): Promise<EmbeddingVector> {
    return this.client.embedQuery(text);
  }
}
