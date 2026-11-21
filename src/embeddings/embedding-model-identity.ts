import { createHash } from "node:crypto";
import type { EmbeddingModelDescriptor } from "./embedding-provider.js";

export const V0_VECTOR_DIMENSIONS = 1536;

/**
 * Canonical, credential-free identity of the embedding representation in V0.
 * The storage layer and the indexing coordinator MUST use this same function.
 */
export function embeddingModelIdentity(model: EmbeddingModelDescriptor) {
  const provider = model.provider.trim();
  const modelName = model.modelName.trim();
  const dimensions = model.dimensions;
  const config = { provider, model: modelName, dimensions, encoding_format: "float" };
  const configHash = createHash("sha256").update(JSON.stringify(config)).digest("hex");
  return { provider, modelName, dimensions, config, configHash };
}
