import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import {
  EMBEDDING_PROVIDER,
  LazyOpenAIEmbeddingProvider,
} from "../embeddings/embedding-provider.token.js";
import { CorpusSearchService } from "../search/corpus-search.service.js";
import { CORPUS_RANKER } from "../search/corpus-ranker.js";
import { PgvectorCorpusRanker } from "../search/pgvector-corpus-ranker.js";
import { McpDocumentToolsService } from "./mcp-document-tools.service.js";

/**
 * A standalone Nest application context will host the MCP stdio transport.
 * Do not import AppModule: HTTP controllers and BullMQ workers do not belong
 * in a local MCP process. Only reuse existing retrieval and database services.
 */
@Module({
  imports: [DatabaseModule],
  providers: [
    { provide: EMBEDDING_PROVIDER, useClass: LazyOpenAIEmbeddingProvider },
    EmbeddingService,
    { provide: CORPUS_RANKER, useClass: PgvectorCorpusRanker },
    CorpusSearchService,
    McpDocumentToolsService,
  ],
  exports: [McpDocumentToolsService],
})
export class McpToolsModule {}
