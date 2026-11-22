import {
  BadRequestException, Body, Controller, HttpCode, HttpStatus,
  Post, ServiceUnavailableException,
} from "@nestjs/common";
import { CorpusSearchService } from "./corpus-search.service.js";

interface CorpusSearchRequest {
  query?: unknown;
  limit?: unknown;
}

/** Read-only global search. Question stays in POST body, not access logs. */
@Controller("search")
export class CorpusSearchController {
  constructor(private readonly searchService: CorpusSearchService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  search(@Body() body: CorpusSearchRequest) {
    if (process.env.SEMANTIC_SEARCH_ENABLED !== "true") {
      throw new ServiceUnavailableException("Busca semântica desabilitada neste ambiente.");
    }
    if (!body || typeof body.query !== "string" || !body.query.trim()) {
      throw new BadRequestException("Informe query como texto não vazio.");
    }
    if (body.limit !== undefined &&
      (typeof body.limit !== "number" || !Number.isSafeInteger(body.limit) ||
      body.limit < 1 || body.limit > 20)) {
      throw new BadRequestException("O limite deve ser um inteiro entre 1 e 20.");
    }
    return this.searchService.search(body.query, body.limit as number | undefined);
  }
}
