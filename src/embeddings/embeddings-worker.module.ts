import { Module } from "@nestjs/common";
import { ChunkEmbeddingStorageService } from "./chunk-embedding-storage.service.js";
import { ChunkEmbeddingGenerationService } from "./chunk-embedding-generation.service.js";
import { EmbeddingService } from "./embedding.service.js";
import { EmbeddingProcessor } from "./embedding.processor.js";
import { DocumentActivationService } from "../documents/document-activation.service.js";
import { EMBEDDING_PROVIDER, LazyOpenAIEmbeddingProvider } from "./embedding-provider.token.js";

@Module({
  providers: [
    { provide: EMBEDDING_PROVIDER, useClass: LazyOpenAIEmbeddingProvider },
    EmbeddingService,
    ChunkEmbeddingStorageService,
    ChunkEmbeddingGenerationService,
    EmbeddingProcessor,
    DocumentActivationService,
  ],
})
export class EmbeddingsWorkerModule {}
