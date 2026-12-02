import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { McpDocumentToolsService } from "../../src/mcp/mcp-document-tools.service.js";

const pageId = randomUUID();
const extractionRunId = randomUUID();
const documentId = randomUUID();

function fixture() {
  const source = {
    pageId,
    pageNumber: 2,
    extractionRunId,
    pageStartOffset: 4,
    pageEndOffset: 15,
    chunkStartOffset: 0,
    chunkEndOffset: 11,
    excerpt: "trecho real",
  };
  const hits = [{
    chunkId: randomUUID(),
    chunkIndex: 0,
    content: "trecho real",
    score: 0.93,
    document: {
      id: documentId, title: "Regulamento",
      originalFilename: "regulamento.pdf", sourceUrl: null,
    },
    sources: [source],
  }];
  const retrieval = {
    listActiveDocuments: vi.fn().mockResolvedValue({ total: 1, truncated: false, documents: [{
      documentId, title: "Regulamento", originalFilename: "regulamento.pdf", sourceUrl: null, pageCount: 2,
    }] }),
    search: vi.fn().mockImplementation(async (query: string) => ({ query, searchedDocuments: 1, results: hits })),
  };
  const prisma = {
    page: {
      findUnique: vi.fn().mockResolvedValue({
        id: pageId, number: 2, extractionRunId,
        content: "Texto integral da página original",
        extractionRun: {
          status: "READY",
          document: {
            id: documentId,
            title: "Regulamento",
            originalFilename: "regulamento.pdf",
            sourceUrl: null,
            activeProcessingRun: { extractionRunId, status: "READY" },
          },
        },
      }),
    },
  };
  return {
    service: new McpDocumentToolsService(prisma as never, retrieval as never),
    retrieval, prisma, hits,
  };
}

describe("McpDocumentToolsService — contrato antes do transporte", () => {
  beforeEach(() => {
    vi.stubEnv("MCP_TOOLS_ENABLED", "true");
    vi.stubEnv("MCP_SEARCH_ENABLED", "true");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("search_documents reutiliza resultados e fontes do Retrieval sem alterá-los", async () => {
    const { service, retrieval, hits } = fixture();
    const response = await service.searchDocuments({
      query: "Quais os requisitos?", limit: 3,
    });
    expect(retrieval.search).toHaveBeenCalledTimes(1);
    expect(retrieval.search).toHaveBeenCalledWith(
      "Quais os requisitos?", 3,
    );
    expect(response).toEqual({
      query: "Quais os requisitos?",
      searchedDocuments: 1,
      results: hits,
    });
    expect(response.results[0].sources[0].pageId).toBe(pageId);
  });

  it("search_documents usa limite 5 quando não informado", async () => {
    const { service, retrieval } = fixture();
    await service.searchDocuments({ query: "Como me inscrevo?" });
    expect(retrieval.search).toHaveBeenCalledWith(
      "Como me inscrevo?", 5,
    );
  });

  it("search_documents rejeita consultas inválidas e nunca chama o provedor", async () => {
    const { service, retrieval } = fixture();
    const bad = [
      null,
      {},
      { query: "x".repeat(2001) },
      { query: "  " },
      { query: 42 },
      { query: "texto", limit: 0 },
      { query: "texto", limit: 21 },
      { query: "texto", limit: "3" },
      { query: "texto", limit: 1.5 },
    ];
    for (const input of bad) {
      await expect(service.searchDocuments(input)).rejects.toThrow();
    }
    expect(retrieval.search).not.toHaveBeenCalled();
  });

  it("list_active_documents não chama OpenAI, mesmo com buscas pagas bloqueadas", async () => {
    vi.stubEnv("MCP_SEARCH_ENABLED", "false");
    const { service, retrieval } = fixture();
    expect(await service.listActiveDocuments()).toMatchObject({
      total: 1, documents: [{ documentId, originalFilename: "regulamento.pdf" }],
    });
    expect(retrieval.listActiveDocuments).toHaveBeenCalledOnce();
    expect(retrieval.search).not.toHaveBeenCalled();
  });

  it("busca paga fica desabilitada por padrão, mesmo com ferramentas habilitadas", async () => {
    vi.stubEnv("MCP_SEARCH_ENABLED", "false");
    const { service, retrieval, prisma } = fixture();
    await expect(service.searchDocuments({ query: "texto" }))
      .rejects.toThrow("Busca MCP desabilitada");
    expect(retrieval.search).not.toHaveBeenCalled();
    // A leitura de páginas não consome tokens e permanece independente.
    expect((await service.getPage({ pageId })).pageId).toBe(pageId);
    expect(prisma.page.findUnique).toHaveBeenCalledTimes(1);
  });

  it("get_page devolve o texto extraído original, documento e versão da extração", async () => {
    const { service, prisma } = fixture();
    expect(await service.getPage({ pageId })).toEqual({
      pageId, pageNumber: 2, extractionRunId,
      content: "Texto integral da página original",
      document: {
        id: documentId, title: "Regulamento",
        originalFilename: "regulamento.pdf", sourceUrl: null,
      },
    });
    expect(prisma.page.findUnique).toHaveBeenCalledWith({
      where: { id: pageId },
      select: expect.objectContaining({
        id: true, number: true, content: true, extractionRunId: true,
      }),
    });
  });

  it("get_page recusa UUID inválido, página inexistente e extração não READY", async () => {
    const { service, prisma } = fixture();
    await expect(service.getPage({ pageId: "123" })).rejects.toThrow("pageId");
    await expect(service.getPage(null)).rejects.toThrow("pageId");
    expect(prisma.page.findUnique).not.toHaveBeenCalled();

    prisma.page.findUnique.mockResolvedValueOnce(null);
    await expect(service.getPage({ pageId })).rejects.toThrow("não encontrada");

    prisma.page.findUnique.mockResolvedValueOnce({
      id: pageId, extractionRun: { status: "PROCESSING" },
    });
    await expect(service.getPage({ pageId })).rejects.toThrow("READY");
  });

  it("get_page bloqueia documento despublicado ou versão histórica", async () => {
    const { service, prisma } = fixture();
    const current = await prisma.page.findUnique({ where: { id: pageId } });

    prisma.page.findUnique.mockResolvedValueOnce({
      ...current, extractionRun: {
        ...current.extractionRun, document: {
          ...current.extractionRun.document, activeProcessingRun: null,
        },
      },
    });
    await expect(service.getPage({ pageId })).rejects.toThrow("acervo publicado");

    prisma.page.findUnique.mockResolvedValueOnce({
      ...current, extractionRun: {
        ...current.extractionRun, document: {
          ...current.extractionRun.document,
          activeProcessingRun: { extractionRunId: randomUUID(), status: "READY" },
        },
      },
    });
    await expect(service.getPage({ pageId })).rejects.toThrow("acervo publicado");
  });

  it("MCP_TOOLS_ENABLED=false bloqueia as três ferramentas antes do acesso ao banco", async () => {
    vi.stubEnv("MCP_TOOLS_ENABLED", "false");
    const { service, prisma, retrieval } = fixture();
    await expect(service.getPage({ pageId })).rejects.toThrow("Ferramentas MCP desabilitadas");
    await expect(service.listActiveDocuments()).rejects.toThrow("Ferramentas MCP desabilitadas");
    await expect(service.searchDocuments({ query: "texto" }))
      .rejects.toThrow("Ferramentas MCP desabilitadas");
    expect(retrieval.search).not.toHaveBeenCalled();
    expect(retrieval.listActiveDocuments).not.toHaveBeenCalled();
    expect(prisma.page.findUnique).not.toHaveBeenCalled();
  });
});
