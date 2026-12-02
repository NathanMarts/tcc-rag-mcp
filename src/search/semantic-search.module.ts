import { Module } from "@nestjs/common";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import { EMBEDDING_PROVIDER, LazyOpenAIEmbeddingProvider } from "../embeddings/embedding-provider.token.js";
import { SemanticSearchController } from "./semantic-search.controller.js";
import { CorpusSearchController } from "./corpus-search.controller.js";
import { CorpusSearchService } from "./corpus-search.service.js";
import { CORPUS_RANKER } from "./corpus-ranker.js";
import { PgvectorCorpusRanker } from "./pgvector-corpus-ranker.js";
import { SemanticSearchService } from "./semantic-search.service.js";

@Module({
  controllers: [SemanticSearchController, CorpusSearchController],
  providers: [
    { provide: EMBEDDING_PROVIDER, useClass: LazyOpenAIEmbeddingProvider },
    EmbeddingService,
    SemanticSearchService,
    { provide: CORPUS_RANKER, useClass: PgvectorCorpusRanker },
    CorpusSearchService,
  ],
})
export class SemanticSearchModule {}
