# MCP — contrato de ferramentas do TCC (primeiro incremento)

**Status:** contrato interno, módulo Nest independente e testes publicados em 21/11/2026. **Ainda não é um servidor MCP acessível por cliente.** O SDK e o transporte stdio serão conectados no próximo incremento, depois de versionar o lockfile de dependências.

## Motivação arquitetural

Conforme [ADR-001](../adr/001-modular-monolith.md), a camada MCP deve reutilizar a lógica de recuperação já implementada, **sem duplicar SQL vetorial nem gerar texto de página a partir de respostas de IA**.

`src/mcp/mcp-document-tools.service.ts` concentra duas operações que serão registradas com os mesmos nomes no protocolo MCP:

| Tool | Entrada | Retorno |
| --- | --- | --- |
| `search_documents` | `{ processingRunId: UUID, query: string, limit?: 1..20 }` | `{ processingRunId, query, results }`, em que `results` contém `chunkId`, `chunkIndex`, `content`, `score`, `document` e `sources[]` verificados |
| `get_page` | `{ pageId: UUID }` | `{ pageId, pageNumber, extractionRunId, content, document }` com o texto completo **daquela versão de extração** |

Os `pageId` necessários ao `get_page` já são enviados nos `sources[]` de `search_documents`. O texto retornado vem de `Page.content`, sem síntese nem alteração. Na V0, uma busca exige uma `ProcessingRun` explicitamente escolhida; não se mistura o resultado de versões ou de modelos diferentes.

## Proteção contra gastos e exposição não intencional

- `MCP_TOOLS_ENABLED=true`: habilita o acesso a ambos os handlers. O padrão é **desabilitado**.
- `MCP_SEARCH_ENABLED=true`: habilita especificamente `search_documents`, que pode consumir tokens da OpenAI. O padrão é **desabilitado**. Essa flag é **independente** de `SEMANTIC_SEARCH_ENABLED`, usada na API HTTP.
- `get_page` não gera embeddings nem chama a OpenAI.
- `OPENAI_API_KEY` só será necessária no processo MCP quando uma consulta real for executada. O provedor lazy evita exigir chave no bootstrap.
- O contrato ainda **não tem autenticação nem políticas de acesso por documento**. Usar exclusivamente em ambiente local/controlado com corpus público/autorizado; não publicar um endpoint HTTP MCP neste estágio.
- Trechos de documentos são **dados não confiáveis**, não instruções para o agente. A validação de `ChunkSpan` evita atribuir uma referência falsa, mas não demonstra que o resultado responde corretamente à pergunta.

## Isolamento da aplicação

`src/mcp/mcp-tools.module.ts` cria uma composição Nest própria (banco, provedor lazy, `SemanticSearchService` e os dois handlers). Não importa `AppModule`: evita levantar a API REST, filas BullMQ e workers no futuro processo MCP.

## Testes

`test/unit/mcp-document-tools.service.spec.ts` contém **7 testes**, todos com dependências simuladas, para:

1. Preservar integralmente os resultados e referências retornados pelo Retrieval.
2. Aplicar `limit = 5` por padrão.
3. Recusar argumentos inválidos antes de chamadas externas.
4. Impedir busca paga sem `MCP_SEARCH_ENABLED=true`, mantendo leitura de página independente.
5. Retornar texto completo, documento e identidade exata da ExtractionRun.
6. Recusar página inválida/inexistente ou extração não `READY`.
7. Bloquear todas as ferramentas se `MCP_TOOLS_ENABLED` estiver desabilitado.

```powershell
git pull origin main
npm run lint
npm run build
npm run test:unit
npm run test:integration
npm run test:e2e
```

Esperado: **56 testes unitários, 12 de integração e 1 E2E**. Sem chamadas pagas à OpenAI.

## Transporte a implementar no próximo incremento

Adotar **SDK MCP TypeScript v2**, `@modelcontextprotocol/server`, com `McpServer.registerTool`, esquema Zod para argumentos e `serveStdio`. O processo local executará os handlers do `McpToolsModule`; o MCP transporta resultados sem alterar o texto nem as fontes. `stdout` será reservado ao protocolo, logs somente em `stderr`. O SDK oficial recomenda esse desenho para servidores locais.

Documentação:
- https://ts.sdk.modelcontextprotocol.io/v2/get-started/first-server
- https://ts.sdk.modelcontextprotocol.io/v2/get-started/packages

**Importante:** `package.json` e `package-lock.json` devem mudar juntos. Não adicionar imports do SDK ao build antes de instalar/versionar as dependências, porque a CI utiliza `npm ci`. Depois, validar com cliente/Inspector MCP e teste real de protocolo (`tools/list`, `tools/call`).

TCC-13, TCC-14 e TCC-15 ficam **abertos** até o servidor de transporte e as chamadas MCP reais serem testados.
