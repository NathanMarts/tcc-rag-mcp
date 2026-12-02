# Embeddings — implementação V0

A V0 usa o modelo OpenAI `text-embedding-3-small`, com **1.536 dimensões**, conforme [ADR-006](../adr/006-embedding-provider.md). O código utiliza um contrato próprio `EmbeddingProvider` e não depende da implementação OpenAI para representar vetores no domínio.

## Componentes atuais

- `embedding-provider.ts`: contrato `embedDocuments(texts)` / `embedQuery(text)` e identidade do modelo.
- `openai-embedding.provider.ts`: adaptador HTTP de geração, com validação de respostas e tratamento limitado de retries/rate limit.
- `embedding-provider.token.ts`: token Nest e inicialização tardia, sem exigir chave OpenAI para subir serviços que não executam embeddings.
- `embedding.service.ts`: valida entrada, quantidade, ordem, dimensão e finitude dos vetores.
- `embedding-model-identity.ts`: identifica configuração sem incluir credenciais.
- `chunk-embedding-generation.service.ts`: lê chunks ordenados, gera em lotes e entrega à persistência.
- `chunk-embedding-storage.service.ts`: grava vetores e metadados `EmbeddingModel` / `ChunkEmbedding` em PostgreSQL + pgvector.
- `embedding-queue.service.ts` e `embedding.processor.ts`: coordenação assíncrona BullMQ.
- `embedding.controller.ts`: comandos e status por `processingRunId`.

## Fluxo e invariantes

1. Uma `ProcessingRun` precisa ter seus chunks em estado `READY` antes de iniciar indexação.
2. Se os embeddings completos do modelo/configuração já existem, reutilizar sem chamada paga; cobertura **parcial** é tratada como erro para inspeção.
3. Gerar lotes de textos em ordem, preservando o vínculo chunk → vetor. O adaptador pode limitar a quantidade por requisição (V0 até 100 textos).
4. Validar que cada texto recebeu exatamente um vetor do tamanho esperado, com valores finitos.
5. Persistir todos os vetores do processamento em transação, protegendo contra gravação duplicada por chunk/modelo.
6. **A geração de embeddings não publica automaticamente** um documento, a menos que a publicação automática esteja habilitada explicitamente e o pipeline cumpra as condições.

`ProcessingRun.status = READY` indica que o **chunking** acabou; a conclusão do índice exige comparar quantidade de chunks e embeddings do modelo V0 e observar o job BullMQ.

## Endpoints e custos

```text
POST /processings/:processingRunId/embeddings
GET  /processings/:processingRunId/embeddings
```

A criação manual de jobs pagos requer `EMBEDDING_JOBS_ENABLED=true`. Para o pipeline completo de upload, também é necessário `AUTO_PIPELINE_ON_UPLOAD=true`. `OPENAI_API_KEY` fica somente no ambiente local/worker e nunca deve ser versionada.

`search_documents` também pode gerar um embedding **da consulta**; busca paga é protegida por `MCP_SEARCH_ENABLED` no MCP e `SEMANTIC_SEARCH_ENABLED` na API HTTP.

## Testes e limitações

Os testes usam provedores falsos/determinísticos para evitar chamadas pagas: contrato, adaptador HTTP, armazenamento pgvector, filas e E2E. Execute `npm run test:unit`, `npm run test:integration` e `npm run test:e2e` contra serviços de **teste**.

- Uma execução concorrente pode gerar custos externos duplicados antes de adquirir o lock de persistência.
- Não há autenticação, orçamento por usuário nem reconciliação completa de jobs perdidos na V0.
- A coluna atual é `vector(1536)`. Comparar modelos com dimensões diferentes exigiria alterações explícitas e está fora do escopo obrigatório.
- Não usar dados de benchmark como alvo de testes destrutivos ou reindexação desnecessária.

Para o fluxo completo, consulte [automatic-ingestion.md](automatic-ingestion.md); para busca e fontes, [semantic-search.md](semantic-search.md).
