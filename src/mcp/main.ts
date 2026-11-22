import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { McpToolsModule } from "./mcp-tools.module.js";
import { McpDocumentToolsService } from "./mcp-document-tools.service.js";
import { createMcpServer } from "./mcp-server.js";

/**
 * A local MCP server process. stdout belongs exclusively to JSON-RPC:
 * never use Nest's console logger or console.log here.
 */
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(McpToolsModule, { logger: false });
  const tools = app.get(McpDocumentToolsService);
  let closing: Promise<void> | undefined;
  const closeApp = () => {
    closing ??= app.close();
    return closing;
  };

  const handle = serveStdio(() => {
    const server = createMcpServer(tools);
    server.server.onclose = () => { void closeApp(); };
    return server;
  });

  const shutdown = () => {
    void handle.close().finally(closeApp);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Falha ao iniciar o servidor MCP.";
  console.error(message);
  process.exitCode = 1;
});
