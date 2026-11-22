# MCP — contrato de ferramentas do TCC (primeiro incremento)

**Status:** handlers de negócio, SDK oficial MCP TypeScript v2, transporte stdio e testes de protocolo publicados em 21/11/2026. Aguardando validação local e CI antes de concluir o servidor.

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

## Servidor MCP `stdio` — implementação publicada

Arquivos:
- `src/mcp/mcp-server.ts`: registra `search_documents` e `get_page` com `McpServer.registerTool` e validação Zod v4.
- `src/mcp/main.ts`: inicializa o `McpToolsModule` como contexto Nest sem API REST nem workers, e expõe `serveStdio`.
- `package.json`/`package-lock.json`: `@modelcontextprotocol/server` (produção), `zod` (schemas), `@modelcontextprotocol/client` (testes).

O processo usa `stdout` **somente para o protocolo MCP JSON-RPC**; logs/falhas de inicialização vão para `stderr`. A conexão termina fechando o contexto Nest e o pool do PostgreSQL.

### Testes de protocolo publicados

`test/unit/mcp-protocol.spec.ts` usa o SDK cliente oficial e `InMemoryTransport.createLinkedPair()` para testar:
- `tools/list` anunciando apenas `search_documents` e `get_page` com seus JSON Schemas;
- `tools/call` para ambas as ferramentas, preservando dados e evidências;
- validação de UUIDs no protocolo, antes de executar handlers;
- falhas de domínio retornadas com `isError=true`.

`test/e2e/mcp.e2e.spec.ts` inicia **o processo real** `node dist/mcp/main.js` via `StdioClientTransport`, realiza `tools/list` e `tools/call get_page` com página de teste no PostgreSQL, e verifica que `search_documents` fica bloqueado quando `MCP_SEARCH_ENABLED=false`. Nunca consome créditos OpenAI.

Os testes de protocolo e stdio devem ser confirmados por execução local/CI. Após essa validação, os critérios mínimos de TCC-13/TCC-14/TCC-15 estarão cobertos para a V0; testes com cliente/agente configurado externamente permanecem no TCC-16.

### Executar localmente

```powershell
git pull origin main
npm ci
npm run build
$env:MCP_TOOLS_ENABLED = "true"
$env:MCP_SEARCH_ENABLED = "false"
# DATABASE_URL pode vir de .env local.
npm run start:mcp
```

O processo permanece em silêncio aguardando que um **cliente MCP** abra seu stdin/stdout. Não digite perguntas diretamente no terminal. Para inspecionar as ferramentas interativamente:

```powershell
npx @modelcontextprotocol/inspector node dist/mcp/main.js
```

Em uma configuração de cliente MCP, informar o comando `node`, argumento `<caminho-absoluto-do-repo>/dist/mcp/main.js`, e variáveis de ambiente adequadas. **Usar uma URL de banco confiável**, com acesso apenas a documentos públicos/autorizados.

A busca real exige separadamente `MCP_SEARCH_ENABLED=true` e `OPENAI_API_KEY` no processo MCP; **não habilitar em host ou servidor público** sem autenticação e limites de custo.

### Validação

```powershell
npm run lint
npm run build
npm run test:unit
npm run test:integration
npm run test:e2e
```

Esperado: **61 testes unitários, 12 de integração e 2 E2E**. A suite anterior (56/12/1) já estava validada localmente, mas a CI reportou erro de regex UUID nos handlers MCP, corrigido em commit posterior.

Documentação oficial:
- https://ts.sdk.modelcontextprotocol.io/v2/get-started/first-server
- https://ts.sdk.modelcontextprotocol.io/v2/testing
- https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio

**Limitação:** as ferramentas retornam dados e referências, não escrevem respostas de linguagem natural; quem decide como formular respostas é o agente cliente. Se a origem dos dados não responde à pergunta, o cliente não deve inventar resposta.
