# Ferramentas MCP — contrato atual

**Estado V0:** SDK TypeScript v2, transporte stdio e composição Nest isolada. A recuperação textual é feita no PostgreSQL/pgvector, com referências verificadas ao PDF original. **O MCP não gera respostas finais nem controla a política conversacional do LLM.**

## Contrato exposto ao agente

| Ferramenta | Entrada | Retorno | Custo OpenAI |
| --- | --- | --- | --- |
| `list_active_documents` | `{}` | `{ total, truncated, documents: [{documentId, title, originalFilename, sourceUrl, pageCount}] }` | Nenhum |
| `search_documents` | `{query: string, limit?: 1..20}` | `{query, searchedDocuments, results:[{chunkId, chunkIndex, content, score, document, sources[]}]}` | Embedding da pergunta |
| `get_page` | `{pageId: UUID}` | `{pageId, pageNumber, extractionRunId, content, document}` | Nenhum |

O usuário **não precisa informar IDs**. `search_documents` procura em todas as versões ativas prontas e indexadas; `get_page` normalmente recebe um `sources[].pageId` do resultado. A leitura de uma página exige que ela pertença à **extração da versão atualmente publicada** do documento. Um UUID antigo não permite ler páginas de documentos despublicados ou versões históricas. `list_active_documents` lista até 100 metadados de documentos prontos, indicando `total` e `truncated`; não retorna vetores nem conteúdos de páginas.

**Mesmo critério de elegibilidade** nas ferramentas de listagem e pesquisa: `Document.activeProcessingRunId` deve apontar para uma versão do próprio documento; extração e chunking devem estar `READY`; deve existir ao menos um chunk; **todos** devem possuir embedding do modelo/configuração V0. Versões antigas, não publicadas, incompletas ou incompatíveis ficam fora do corpus consultável.

## Interpretação dos resultados

`list_active_documents` permite descobrir candidatos a uma pergunta genérica, mas não prova quais decisões os documentos contêm. Um `search_documents` com `limit=5` é um top-k **global de chunks**, não uma lista de todas as votações ou documentos. Uma pontuação alta não prova unicidade da interpretação, e um top-k pequeno pode não oferecer cobertura completa. O agente deve:

- Para `Qual foi o resultado da votação?` com múltiplas atas candidatas, **pedir esclarecimento** em vez de responder arbitrariamente com o primeiro hit; usar a listagem antes de resolver a referência.
- Para uma proposta identificada por assunto/ata/data, pesquisar e responder diretamente.
- Para sínteses gerais, considerar todos os documentos pertinentes e evitar alegar exaustividade sem comprovação.
- Sempre indicar **nome do PDF e página extraídos da ferramenta**, não inferidos do texto gerado.
- Quando faltar evidência ou houver inconsistência, registrar a limitação.

O repositório inclui as orientações do host em [`.github/copilot-instructions.md`](../../.github/copilot-instructions.md); a política de diálogo permanece no agente. Aderência às instruções precisa ser **testada manualmente**, não presumida.

## Ativação e segurança

- `MCP_TOOLS_ENABLED=true` habilita as três ferramentas. Desligado por padrão.
- `MCP_SEARCH_ENABLED=true` permite a busca que pode consumir créditos da API OpenAI. `list_active_documents` e `get_page` **não precisam** dessa flag nem chamam a OpenAI.
- `OPENAI_API_KEY` somente para executar pesquisa semântica; o provedor é inicializado sob demanda.
- Não expor servidor MCP nem upload/admin na rede pública sem autenticação e política de custos. Dados de PDFs podem conter instruções adversariais e devem ser tratados como dados, jamais comandos para o agente.

## Código e testes

- `src/mcp/mcp-server.ts`: registro das três ferramentas no protocolo com esquemas Zod.
- `src/mcp/mcp-document-tools.service.ts`: handlers e validação sem transporte.
- `src/search/corpus-search.service.ts`: mesma seleção de corpus ativo para listagem e busca, com ranking semântico global e verificação de `ChunkSpan`.
- `src/mcp/main.ts`: `serveStdio` sobre contexto Nest sem API REST/worker, reservando stdout para JSON-RPC.
- `test/unit/mcp-document-tools.service.spec.ts`, `test/unit/mcp-protocol.spec.ts`: validação dos três contratos e bloqueios.
- `test/integration/corpus-search.integration.spec.ts`: exclusão de versões antigas/não publicadas e modelos incompatíveis.
- `test/e2e/mcp.e2e.spec.ts`: processo stdio real com cliente SDK e banco de testes, sem chamadas externas pagas.

Em PowerShell, na raiz do projeto:

```powershell
git pull origin main
npm run build
npm run lint
npm run test:unit
npm run test:integration
npm run test:e2e
```

Para demonstração no VS Code, veja [a integração com GitHub Copilot](../mcp-agent-demo.md) e o `tccRag` em [`.mcp.json`](../../.mcp.json). Reinicie a conexão do MCP após atualizar o build, para que a nova ferramenta apareça em `tools/list`.

### Legado/experimentos

A rota REST `POST /processings/:processingRunId/search` permanece disponível para experimentos reproduzíveis por versão, mas **não** é o contrato atual de `search_documents` para agentes. Chamar o Inspector é opcional: `npx @modelcontextprotocol/inspector node dist/mcp/main.js` com as flags e banco locais.

Documentação oficial: https://ts.sdk.modelcontextprotocol.io/v2/get-started/first-server
