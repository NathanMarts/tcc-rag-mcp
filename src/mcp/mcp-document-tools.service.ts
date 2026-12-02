import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { CorpusSearchService } from "../search/corpus-search.service.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireToolsEnabled(): void {
  if (process.env.MCP_TOOLS_ENABLED !== "true") {
    throw new ServiceUnavailableException("Ferramentas MCP desabilitadas neste ambiente.");
  }
}

export interface SearchDocumentsInput {
  query: string;
  limit?: number;
}

export interface GetPageInput {
  pageId: string;
}

/**
 * Domain-facing MCP tool handlers. This layer deliberately does not import an
 * MCP SDK or implement a wire transport: stdio/HTTP will adapt the methods.
 *
 * The retrieval and original-page data are shared with REST; no answer or
 * provenance is fabricated by the MCP adapter.
 */
@Injectable()
export class McpDocumentToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly retrieval: CorpusSearchService,
  ) {}

  /**
   * Inspect the searchable document inventory without calling OpenAI.
   * Multiple plausible documents should prompt disambiguation; the inventory
   * itself is not evidence that a particular voting result exists.
   */
  async listActiveDocuments() {
    requireToolsEnabled();
    return this.retrieval.listActiveDocuments();
  }

  async searchDocuments(input: unknown) {
    requireToolsEnabled();
    // Query embedding may incur a paid OpenAI request.
    if (process.env.MCP_SEARCH_ENABLED !== "true") {
      throw new ServiceUnavailableException("Busca MCP desabilitada neste ambiente.");
    }
    if (!isRecord(input) || typeof input.query !== "string" || !input.query.trim()
      || input.query.length > 2000) {
      throw new BadRequestException("query precisa conter uma pergunta não vazia.");
    }
    if (input.limit !== undefined && (typeof input.limit !== "number"
      || !Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 20)) {
      throw new BadRequestException("limit deve ser um inteiro entre 1 e 20.");
    }
    const query = input.query;
    const limit = input.limit === undefined ? 5 : input.limit as number;
    return this.retrieval.search(query, limit);
  }

  async getPage(input: unknown) {
    requireToolsEnabled();
    if (!isRecord(input) || typeof input.pageId !== "string"
      || !UUID.test(input.pageId)) {
      throw new BadRequestException("pageId precisa ser um UUID válido.");
    }
    const page = await this.prisma.page.findUnique({
      where: { id: input.pageId },
      select: {
        id: true,
        number: true,
        content: true,
        extractionRunId: true,
        extractionRun: {
          select: {
            status: true,
            document: {
              select: {
                id: true, title: true, originalFilename: true, sourceUrl: true,
                activeProcessingRun: {
                  select: { extractionRunId: true, status: true },
                },
              },
            },
          },
        },
      },
    });
    if (!page) throw new NotFoundException("Página não encontrada.");
    if (page.extractionRun.status !== "READY") {
      throw new ConflictException("A extração da página ainda não está READY.");
    }
    // The MCP exposes the published corpus only: a known page UUID must not
    // bypass document unpublication or access a historical extraction.
    const active = page.extractionRun.document.activeProcessingRun;
    if (!active || active.status !== "READY"
      || active.extractionRunId !== page.extractionRunId) {
      throw new NotFoundException("Página não disponível no acervo publicado.");
    }
    // Return the exact text of the selected extraction version, not a
    // regenerated excerpt or content from a different extraction run.
    return {
      pageId: page.id,
      pageNumber: page.number,
      extractionRunId: page.extractionRunId,
      content: page.content,
      document: {
        id: page.extractionRun.document.id,
        title: page.extractionRun.document.title,
        originalFilename: page.extractionRun.document.originalFilename,
        sourceUrl: page.extractionRun.document.sourceUrl,
      },
    };
  }
}
