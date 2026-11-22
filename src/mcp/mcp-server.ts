import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { McpDocumentToolsService } from "./mcp-document-tools.service.js";

const uuid = z.uuid();
const MAX_QUERY_CHARACTERS = 2000;

/**
 * MCP protocol adapter. All business logic and provenance verification are
 * delegated to McpDocumentToolsService, shared with the REST retrieval layer.
 */
export function createMcpServer(tools: McpDocumentToolsService): McpServer {
  const server = new McpServer({ name: "ufrrj-tcc-rag", version: "0.1.0" });

  server.registerTool(
    "list_active_documents",
    {
      description: "Lista títulos, nomes de arquivos e quantidade de páginas de documentos ativos e completamente indexados, sem usar a API OpenAI. Para perguntas vagas como 'Qual foi o resultado da votação?', consulte primeiro quais atas/documentos podem ser candidatos. Se houver múltiplas votações plausíveis, peça ao usuário qual delas deseja; a lista de títulos NÃO comprova votos ou resultados. Máximo de 100 documentos por chamada; confira truncated.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        const data = await tools.listActiveDocuments();
        return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Não foi possível listar o acervo ativo.";
        return { isError: true, content: [{ type: "text" as const, text: message }] };
      }
    },
  );

  server.registerTool(
    "search_documents",
    {
      description: "Pesquisa no acervo de PDFs institucionais disponíveis (versões ativas e indexadas). Use quando a pergunta depender dos documentos da UFRRJ. Se a pergunta for ambígua (ex.: qual votação?), descubra primeiro os documentos candidatos com list_active_documents; o primeiro hit não prova que seja a única votação. Recebe apenas a pergunta, sem UUIDs. Retorna trechos, scores, título do PDF e páginas verificáveis; não cria uma resposta pronta. Se não houver evidência, esclareça a limitação.",
      inputSchema: z.object({
        query: z.string().trim().min(1).max(MAX_QUERY_CHARACTERS).describe("Pergunta em linguagem natural"),
        limit: z.number().int().min(1).max(20).optional().describe("Máximo de resultados (padrão: 5)"),
      }),
    },
    async (args) => {
      try {
        const data = await tools.searchDocuments(args);
        return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Não foi possível pesquisar os documentos.";
        return { isError: true, content: [{ type: "text" as const, text: message }] };
      }
    },
  );

  server.registerTool(
    "get_page",
    {
      description: "Lê o texto integral extraído de uma página específica de PDF, com o documento, número de página e versão de extração. Use o pageId retornado por search_documents.",
      inputSchema: z.object({
        pageId: uuid.describe("UUID da Page, recebido em sources[].pageId"),
      }),
    },
    async (args) => {
      try {
        const data = await tools.getPage(args);
        return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Não foi possível ler a página.";
        return { isError: true, content: [{ type: "text" as const, text: message }] };
      }
    },
  );

  return server;
}
