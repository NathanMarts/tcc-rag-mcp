import "reflect-metadata";
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client.js";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

describe("MCP stdio: client → tools/list → tools/call → database", () => {
  let prisma: PrismaClient;
  let client: Client;
  let documentId: string;
  let extractionRunId: string;
  let pageId: string;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL obrigatório para E2E MCP.");
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await prisma.$connect();

    documentId = randomUUID();
    await prisma.document.create({
      data: {
        id: documentId, title: "Documentação MCP E2E",
        originalFilename: "mcp-fixture.pdf",
        storageKey: `mcp-e2e/${documentId}.pdf`,
        sha256: "b".repeat(64), sizeBytes: 128n,
      },
    });
    const extraction = await prisma.extractionRun.create({
      data: {
        documentId, status: "READY", extractorName: "mcp-fixture",
        extractorVersion: "1",
        pages: { create: [{ number: 1, content: "Página original da documentação MCP" }] },
      },
      include: { pages: true },
    });
    extractionRunId = extraction.id;
    pageId = extraction.pages[0].id;

    const inherited = Object.fromEntries(
      Object.entries(process.env).filter((entry): entry is [string, string] =>
        typeof entry[1] === "string"),
    );

    client = new Client({ name: "tcc-stdio-test", version: "1.0.0" });
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: ["dist/mcp/main.js"],
      env: {
        ...inherited,
        DATABASE_URL: url,
        MCP_TOOLS_ENABLED: "true",
        MCP_SEARCH_ENABLED: "false",
      },
    }));
  }, 30_000);

  afterAll(async () => {
    await client?.close();
    if (prisma) {
      if (extractionRunId) {
        await prisma.page.deleteMany({ where: { extractionRunId } });
        await prisma.extractionRun.delete({ where: { id: extractionRunId } });
      }
      if (documentId) await prisma.document.delete({ where: { id: documentId } });
      await prisma.$disconnect();
    }
  }, 30_000);

  it("descobre as três ferramentas e lê uma página real sem chamar a OpenAI", async () => {
    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "get_page", "list_active_documents", "search_documents",
    ]);
    const inventory = await client.callTool({
      name: "list_active_documents", arguments: {},
    });
    expect(inventory.isError).not.toBe(true);
    const inventoryContent = inventory.content[0];
    if (inventoryContent.type !== "text") throw new Error("Esperada listagem textual MCP.");
    const inventoryData = JSON.parse(inventoryContent.text) as {
      total: number; documents: Array<{ documentId: string }>;
    };
    // This test PDF has pages but no published embedding version, so it must
    // never be exposed as a searchable document.
    expect(inventoryData.documents).not.toContainEqual(
      expect.objectContaining({ documentId }),
    );

    const response = await client.callTool({
      name: "get_page", arguments: { pageId },
    });
    expect(response.isError).not.toBe(true);
    const content = response.content[0];
    if (content.type !== "text") throw new Error("Esperado resultado textual MCP.");
    const page = JSON.parse(content.text) as {
      pageId: string; pageNumber: number; extractionRunId: string;
      content: string; document: { id: string; originalFilename: string };
    };
    expect(page).toEqual({
      pageId,
      pageNumber: 1,
      extractionRunId,
      content: "Página original da documentação MCP",
      document: expect.objectContaining({
        id: documentId,
        originalFilename: "mcp-fixture.pdf",
      }),
    });

    const search = await client.callTool({
      name: "search_documents",
      arguments: { query: "documentação", limit: 2 },
    });
    expect(search.isError).toBe(true);
    const text = search.content[0];
    if (text.type !== "text") throw new Error("Esperado erro textual MCP.");
    expect(text.text).toContain("Busca MCP desabilitada");
  });
});
