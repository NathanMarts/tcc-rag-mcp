# TCC-11 — Busca semântica (primeiro incremento)

**Status:** primeiro incremento de busca exata aprovado na CI em 21/11/2026. Endpoint HTTP e seus testes publicados; aguardando validação local e CI.

## Contrato inicial

Arquivo: `src/search/semantic-search.service.ts`.

`search(processingRunId, query, limit = 5)` retorna chunks ordenados pela **distância cosseno** do pgvector, convertida em `score = 1 - distance` (maior é melhor). Para a V0, `limit` deve ser inteiro entre 1 e 20.

O serviço exige explicitamente uma `ProcessingRun` para impedir mistura entre versões diferentes de chunking. A seleção de `Document.activeProcessingRunId` e busca em múltiplos documentos serão incrementos posteriores. Não ativa versões automaticamente.

## Invariantes

- Rejeita identificadores inválidos, consulta vazia, limites fora do intervalo e ProcessingRun fora de `READY`.
- Resolve o modelo exato por `provider`, `modelName`, `dimensions` e `configHash`, como na geração/persistência.
- Requer que o número de embeddings armazenados para o modelo seja igual ao número de chunks da execução antes de chamar `EmbeddingService.embedQuery`. Assim não cobra uma chamada externa para um índice incompleto.
- Só utiliza a consulta vetorizada depois da validação e exige vetor de 1.536 dimensões e valores representáveis em float32, não inteiramente nulos.
- Executa SQL **parametrizado** via Prisma `$queryRaw` para selecionar os resultados; não usa `$queryRawUnsafe`.
- O operador `<=>` calcula distância cosseno. O filtro `processing_run_id` impede mistura entre versões; `embedding_model_id` impede misturar modelos.
- Retorna `chunkId`, `chunkIndex`, `content` e `score`. Ainda não retorna páginas/citações; isso será implementado no TCC-12.
- Esta fase realiza busca exata por similaridade no banco. Avaliaremos índice ANN apenas com corpus/medições que o justifiquem.

## Testes

- `test/unit/semantic-search.service.spec.ts`: 4 testes para pontuação, validação, pré-condições de indexação e vetores inválidos. Mocka banco e provedor.
- `test/integration/semantic-search.integration.spec.ts`: 2 testes com PostgreSQL/pgvector reais para verificar ordenação, `limit`, isolamento por ProcessingRun e recusa de índice incompleto. Utiliza embeddings determinísticos e **não realiza chamadas pagas**.

## Validar

Com `DATABASE_URL` configurada para `tcc_test` (porta `55433`):

```powershell
git pull origin main
npm run lint
npm run build
npm run test:unit
npm run test:integration
```

Esperado: 43 testes unitários e 12 testes de integração se os novos testes passarem. Conferir GitHub Actions após a publicação.

## Próximas etapas

1. Validar ranking e estabilidade com dados reais de teste.
2. Criar endpoint de busca e integração E2E com provedor simulado.
3. Conectar resultados às páginas e `ChunkSpan` para entregar evidências rastreáveis (TCC-12).
4. Habilitar seleção da versão ativa por documento, somente após completar indexação e testes de rollback.

## Segundo incremento — API HTTP (publicado, pendente validação)

`POST /processings/:processingRunId/search`

Exemplo de corpo JSON:

```json
{
  "query": "Como é feita a matrícula?",
  "limit": 5
}
```

Retorna **HTTP 200** e uma lista de resultados com `chunkId`, `chunkIndex`, `content` e `score`. Os resultados ainda **não** incluem as referências às páginas, que serão implementadas no TCC-12. A busca permanece limitada à `ProcessingRun` informada e inteiramente indexada.

- Implementação: `src/search/semantic-search.controller.ts` e `src/search/semantic-search.module.ts`, registrados em `AppModule`.
- **Chamada paga opt-in:** define `SEMANTIC_SEARCH_ENABLED=true` na API, somente em ambiente local/controlado; na ausência dessa configuração o endpoint responde HTTP 503 sem consultar a OpenAI.
- O adaptador OpenAI é inicializado apenas na primeira chamada, exigindo `OPENAI_API_KEY` no backend se a busca real for habilitada.
- A requisição exige `query` textual não vazia. `limit` é opcional, inteiro entre 1 e 20 (padrão 5). A rota usa `POST` para evitar a pergunta em URLs e logs de acesso.
- Ainda **não existe autenticação, limite por usuário ou orçamento**; não habilitar a rota em serviço público sem controles de acesso e custo.
- `test/unit/semantic-search.controller.spec.ts`: 4 novos testes com mock, cobrindo entrada, payload inválido e flag desabilitada.
- `test/e2e/extraction.e2e.spec.ts`: fluxo E2E estendido para consultar via HTTP os vetores já gerados, com provedor de documentos/consultas **fictício**, e confirmar HTTP 503 quando a busca estiver desabilitada.

Para validar este incremento:

```powershell
git pull origin main
npm run lint
npm run build
npm run test:unit
npm run test:integration
npm run test:e2e
```

Esperado: **47 testes unitários, 12 de integração e 1 E2E**, mantendo o teste E2E sem chamadas reais à OpenAI. A execução do GitHub Actions também precisa ficar verde.

**Próximo incremento:** anexar `ChunkSpan` e `Page` aos resultados com número de página, `Document` e offsets para evidência rastreável.
