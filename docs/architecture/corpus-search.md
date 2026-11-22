# TCC-33/34 — Busca global em linguagem natural

## Objetivo

O usuário faz uma pergunta sem fornecer IDs técnicos. O backend pesquisa todos os documentos que têm **uma versão ativa** do processamento, pronta e completamente indexada, e devolve trechos classificados globalmente com fonte e página. O agente (Copilot ou outro host MCP) sintetiza a resposta final ou pede esclarecimentos quando o contexto é insuficiente.

## Nova ferramenta MCP

```typescript
search_documents({ query: string, limit?: number })
```

- `query`: obrigatória, texto de 1 a 2000 caracteres.
- `limit`: opcional, inteiro de 1 a 20 (padrão 5); **limite total do acervo**, não por documento.
- Resposta: `{ query, searchedDocuments, results }`. Cada item de `results` contém `content`, `score`, `document` e `sources[]` com páginas, offsets e trechos de origem.
- `searchedDocuments = 0` sinaliza que nenhum documento tinha versão ativa e integralmente indexada para o modelo configurado. O agente **não** deve inventar uma resposta nesse caso.
- A ferramenta `get_page({pageId})` continua disponível para o **agente** confirmar o texto integral da página encontrada. O usuário não informa `pageId`.

A interface anterior de MCP que exigia `processingRunId` foi substituída. A busca REST por versão (`POST /processings/:processingRunId/search`) **continua existindo** para experimentos reprodutíveis.

## Seleção do acervo e consistência

1. Resolver a identidade do modelo do embedding da pergunta (`provider`, `modelName`, `dimensions`, `configHash`).
2. Selecionar `Document.activeProcessingRunId` com `ProcessingRun.status=READY`, `ExtractionRun.status=READY`, vínculo com o mesmo documento e ao menos um chunk.
3. Excluir qualquer versão com chunk sem embedding para o modelo selecionado. Não incluir versões históricas não ativas, documentos sem versão publicada nem indexações parciais.
4. Fixar os IDs de processamento elegíveis encontrados **antes de chamar a API paga**. Se a lista ficar vazia, retornar resultado vazio sem gerar embedding da consulta.
5. Gerar **um único embedding** para a consulta e executar um **único ranking global** no pgvector, ordenando por distância cosseno com `LIMIT` global.
6. Recuperar `ChunkSpan` / `Page` dos chunks vencedores, verificar offsets UTF-16 e reconstrução exata do texto antes de devolver os resultados.

Se uma versão for ativada/desativada concorrentemente, a busca corrente utiliza o conjunto de versões selecionado antes da vetorização; a próxima consulta verá a nova publicação. Essa seleção é uma fotografia lógica de IDs, não uma transação SQL aberta durante a chamada externa.

A V0 usa busca exata por distância cosseno, sem índices ANN e sem filtros dinâmicos de domínio/ano. A compreensão de ambiguidades e a escolha de pedir esclarecimentos são responsabilidade do **agente**, não do MCP.

## API REST

`POST /search` com corpo:

```json
{
  "query": "Qual foi o resultado da votação?",
  "limit": 3
}
```

A API aceita o endpoint somente com `SEMANTIC_SEARCH_ENABLED=true` em ambiente confiável. O MCP exige `MCP_TOOLS_ENABLED=true` e `MCP_SEARCH_ENABLED=true`. Cada busca pode consumir tokens na API OpenAI por gerar o embedding da pergunta.

Para testar localmente no PowerShell (com API inicializada):

```powershell
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:3000/search" `
  -ContentType "application/json" `
  -Body '{"query":"Qual foi o resultado da votação?","limit":3}'
```

O servidor MCP pode consultar o banco local mesmo com API e worker desligados.

## Pré-requisito: publicar a versão

Sem publicação explícita da versão ativa, **mesmo um documento com embeddings completos não será pesquisado**. Use as rotas de [TCC-32](active-processing-run.md) para ativar a versão antes de consultar.

O PDF sintético utilizado no teste manual:

- documentId: `ff456914-e1dd-4b3f-b847-3121d0c7a6c6`
- processingRunId: `57552be5-2817-4089-b2ac-45009e45f398`

Esses identificadores são usados **somente na administração** para publicar uma versão; nunca devem ser pedidos ao usuário final ou ao agente durante a pergunta.

## Testes de regressão

- Unidade: validação, modelo ausente, corpus vazio (sem cobrança), ranking entre documentos, score, fontes e recusa de inconsistências.
- Integração PostgreSQL + pgvector com vetores simulados: seleção de duas versões ativas, limite/ranking global, exclusão da versão histórica mais relevante e de documento indexado mas não publicado; incompatibilidade de modelo e documento sem embeddings.
- MCP protocolo: `tools/list` anuncia `query` como único parâmetro obrigatório; `get_page` preservado.
- MCP com agente externo: após `git pull` e `npm run build`, reiniciar o servidor MCP no VS Code para atualizar o schema e perguntar sem UUID.

**Atenção:** não usar ambientes de produção sem autenticação, autorização por corpus e limites de gastos. As versões ativas da V0 são globais, sem segregação por usuário.
