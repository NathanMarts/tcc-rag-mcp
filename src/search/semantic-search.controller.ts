import {
  BadRequestException, Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, ServiceUnavailableException,
} from "@nestjs/common";
import { SemanticSearchService } from "./semantic-search.service.js";

interface SearchRequest {
  query?: unknown;
  limit?: unknown;
}

/**
 * Explicit, read-only search against one indexed ProcessingRun.
 * POST keeps the question out of URLs and proxy access logs.
 */
@Controller("processings/:processingRunId/search")
export class SemanticSearchController {
  constructor(private readonly searchService: SemanticSearchService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async search(
    @Param("processingRunId", new ParseUUIDPipe()) processingRunId: string,
    @Body() body: SearchRequest,
  ) {
    // Query embeddings may call an external paid provider. Keep disabled
    // unless explicitly enabled in a trusted/local environment.
    if (process.env.SEMANTIC_SEARCH_ENABLED !== "true") {
      throw new ServiceUnavailableException("Busca semântica desabilitada neste ambiente.");
    }
    if (!body || typeof body.query !== "string" || !body.query.trim()) {
      throw new BadRequestException("Informe query como texto não vazio.");
    }
    if (body.limit !== undefined &&
      (typeof body.limit !== "number" || !Number.isSafeInteger(body.limit))) {
      throw new BadRequestException("O limite deve ser um número inteiro entre 1 e 20.");
    }
    return this.searchService.search(processingRunId, body.query, body.limit as number | undefined);
  }
}
