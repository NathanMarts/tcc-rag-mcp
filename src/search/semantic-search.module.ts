import { Module } from "@nestjs/common";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import { EMBEDDING_PROVIDER, LazyOpenAIEmbeddingProvider } from "../embeddings/embedding-provider.token.js";
import { SemanticSearchController } from "./semantic-search.controller.js";
import { SemanticSearchService } from "./semantic-search.service.js";

@Module({
  controllers: [SemanticSearchController],
  providers: [
    { provide: EMBEDDING_PROVIDER, useClass: LazyOpenAIEmbeddingProvider },
    EmbeddingService,
    SemanticSearchService,
  ],
})
export class SemanticSearchModule {}
