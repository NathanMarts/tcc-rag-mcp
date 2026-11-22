import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createMcpServer } from "../../src/mcp/mcp-server.js";

const pageId = "44ac058b-0737-4f0e-a57d-f930c6211155";

describe("MCP protocol: tools/list and tools/call", () => {
  let client: Client;
  let server: ReturnType<typeof createMcpServer>;
  let handlers: {
    searchDocuments: ReturnType<typeof vi.fn>;
    listActiveDocuments: ReturnType<typeof vi.fn>;
    getPage: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    handlers = {
      listActiveDocuments: vi.fn().mockResolvedValue({ total: 2, truncated: false, documents: [
        { documentId: "doc-a", title: "Ata A", originalFilename: "ata-a.pdf", sourceUrl: null, pageCount: 2 },
        { documentId: "doc-b", title: "Ata B", originalFilename: "ata-b.pdf", sourceUrl: null, pageCount: 3 },
      ] }),
      searchDocuments: vi.fn().mockResolvedValue({
        searchedDocuments: 1,
        query: "edital",
        results: [{
          chunkId: "chunk-fake",
          content: "texto extraído",
          score: 0.92,
          sources: [{ pageId, pageNumber: 2, excerpt: "texto extraído" }],
        }],
      }),
      getPage: vi.fn().mockResolvedValue({
        pageId, pageNumber: 2, extractionRunId: "extract-fake",
        content: "texto integral original",
      }),
    };

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    server = createMcpServer(handlers as never);
    client = new Client({ name: "tcc-test-client", version: "1.0.0" });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client?.close();
    await server?.close();
  });

  it("tools/list anuncia as três ferramentas e seus schemas", async () => {
    const result = await client.listTools();
    expect(result.tools.map((tool) => tool.name).sort())
      .toEqual(["get_page", "list_active_documents", "search_documents"]);
    const listing = result.tools.find((tool) => tool.name === "list_active_documents")!;
    expect(listing.inputSchema.required ?? []).toEqual([]);
    const search = result.tools.find((tool) => tool.name === "search_documents")!;
    expect(search.inputSchema.required).toEqual(["query"]);
    expect(search.inputSchema.properties).not.toHaveProperty("processingRunId");
    expect(search.inputSchema.properties).toHaveProperty("limit");
    const page = result.tools.find((tool) => tool.name === "get_page")!;
    expect(page.inputSchema.required).toContain("pageId");
  });

  it("tools/call lista documentos candidatos sem requerer UUID nem pergunta", async () => {
    const response = await client.callTool({ name: "list_active_documents", arguments: {} });
    expect(response.isError).not.toBe(true);
    expect(handlers.listActiveDocuments).toHaveBeenCalledOnce();
    const content = response.content[0];
    if (content.type !== "text") throw new Error("MCP inventory text expected");
    const data = JSON.parse(content.text);
    expect(data.total).toBe(2);
    expect(data.documents.map((d: { originalFilename: string }) => d.originalFilename))
      .toEqual(["ata-a.pdf", "ata-b.pdf"]);
  });

  it("tools/call encaminha search_documents e preserva dados e fonte", async () => {
    const response = await client.callTool({
      name: "search_documents",
      arguments: { query: "edital", limit: 2 },
    });
    expect(response.isError).not.toBe(true);
    expect(handlers.searchDocuments).toHaveBeenCalledOnce();
    expect(handlers.searchDocuments).toHaveBeenCalledWith({
      query: "edital", limit: 2,
    });
    const content = response.content[0];
    expect(content.type).toBe("text");
    if (content.type !== "text") throw new Error("MCP tool text result expected");
    const data = JSON.parse(content.text) as {
      results: Array<{ sources: Array<{ pageId: string }> }>;
    };
    expect(data.results[0].sources[0].pageId).toBe(pageId);
  });

  it("tools/call recupera a página original por get_page", async () => {
    const response = await client.callTool({
      name: "get_page", arguments: { pageId },
    });
    expect(response.isError).not.toBe(true);
    expect(handlers.getPage).toHaveBeenCalledWith({ pageId });
    const content = response.content[0];
    if (content.type !== "text") throw new Error("MCP page text result expected");
    expect(JSON.parse(content.text)).toEqual({
      pageId, pageNumber: 2, extractionRunId: "extract-fake",
      content: "texto integral original",
    });
  });

  it("rejeita argumentos inválidos antes dos handlers", async () => {
    const result = await client.callTool({
      name: "search_documents",
      arguments: { query: "" },
    });
    expect(result.isError).toBe(true);
    expect(handlers.searchDocuments).not.toHaveBeenCalled();

    const invalidPage = await client.callTool({
      name: "get_page", arguments: { pageId: "not-a-uuid" },
    });
    expect(invalidPage.isError).toBe(true);
    expect(handlers.getPage).not.toHaveBeenCalled();
  });

  it("propaga falhas dos handlers como erro de tool, não como resposta inventada", async () => {
    handlers.getPage.mockRejectedValueOnce(new Error("Página não encontrada."));
    const response = await client.callTool({ name: "get_page", arguments: { pageId } });
    expect(response.isError).toBe(true);
    const content = response.content[0];
    if (content.type !== "text") throw new Error("MCP tool text result expected");
    expect(content.text).toContain("não encontrada");
  });
});
