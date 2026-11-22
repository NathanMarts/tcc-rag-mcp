# TCC-11 — Busca semântica (primeiro incremento)

**Status:** TCC-11 aprovado localmente (47 testes unitários, 12 de integração e 1 E2E) e na CI em 21/11/2026. TCC-12 — resultado com páginas e offsets — publicado, aguardando validação.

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

## Terceiro incremento — referências documentais verificáveis (TCC-12)

O endpoint retorna o mesmo ranking por similaridade, mas cada resultado agora contém:

- `document`: `id`, `title`, `originalFilename`, `sourceUrl` (pode ser `null`, especialmente quando o documento foi enviado manualmente).
- `sources[]`: uma referência por `ChunkSpan` do resultado, na ordem original do chunk. Cada referência possui `pageId`, `pageNumber`, `extractionRunId`, `pageStartOffset`, `pageEndOffset`, `chunkStartOffset`, `chunkEndOffset` e `excerpt` extraído da `Page.content`.

**Exemplo ilustrativo** de chunk que atravessa duas páginas:

```json
{
  "chunkId": "…",
  "chunkIndex": 0,
  "content": "Texto semelhante",
  "score": 0.93,
  "document": {
    "id": "…",
    "title": "Regulamento",
    "originalFilename": "regulamento.pdf",
    "sourceUrl": null
  },
  "sources": [
    {
      "pageId": "…",
      "pageNumber": 1,
      "extractionRunId": "…",
      "pageStartOffset": 0,
      "pageEndOffset": 10,
      "chunkStartOffset": 0,
      "chunkEndOffset": 10,
      "excerpt": "Texto seme"
    },
    {
      "pageId": "…",
      "pageNumber": 2,
      "extractionRunId": "…",
      "pageStartOffset": 0,
      "pageEndOffset": 6,
      "chunkStartOffset": 10,
      "chunkEndOffset": 16,
      "excerpt": "lhante"
    }
  ]
}
```

Os offsets são em **unidades UTF-16**, com início inclusivo e fim exclusivo (`[start,end)`), compatíveis com `String.prototype.slice` no JavaScript. O campo `excerpt` é transcrito diretamente do texto extraído de cada página, **não é uma justificativa escrita pelo modelo**.

### Garantias da V0

1. A busca carrega os `ChunkSpan` associados aos hits após o ranking e verifica que as páginas pertencem à **mesma ExtractionRun**.
2. Os spans devem começar no offset 0 do chunk, ser contíguos e terminar exatamente no comprimento do chunk; índices e tamanhos precisam ser válidos.
3. Cada `excerpt` precisa corresponder simultaneamente aos offsets da `Page.content` e da `Chunk.content`.
4. Caso falte um span, haja lacunas, página de outra extração ou texto inconsistente, a consulta falha com conflito (HTTP 409): **não devolvemos referências fabricadas ou silenciosamente incompletas**.
5. Uma referência identifica uma **página e trecho de texto extraído**, não garante coordenadas visuais do PDF, nem que o trecho sozinho responde à pergunta. Essa validação semântica exigirá avaliação de relevância mais adiante.
6. Resultados com origem multipágina possuem mais de um item em `sources[]` e conservam a ordem para reconstruir o texto integral do chunk.
7. A consulta continua restrita à `ProcessingRun` e ao modelo de embedding especificados; ainda não seleciona versões ativas nem pesquisa todo o corpus.

### Testes publicados (aguardando validação)

- `test/unit/semantic-search.service.spec.ts`: mais **2 casos**, cobrindo spans multipágina com emoji (UTF-16) e recusa de referências ausentes/inconsistentes.
- `test/integration/semantic-search.integration.spec.ts`: teste real de pgvector agora cria `Page` e `ChunkSpan` de duas páginas para um resultado, verificando título, número da página, offsets e reconstrução do texto.
- `test/e2e/extraction.e2e.spec.ts`: o E2E completo confere `document`, `sources[]` e equivalência entre `excerpt` e os trechos originais das páginas.

### Validação local

Com `DATABASE_URL`/Redis apontando **somente para o ambiente de testes**:

```powershell
git pull origin main
npm run lint
npm run build
npm run test:unit
npm run test:integration
npm run test:e2e
```

Resultado esperado: **49 testes unitários, 12 testes de integração e 1 E2E**; os testes permanecem sem chamadas pagas à OpenAI.

**Próxima etapa:** disponibilizar leitura direta de uma página (`get_page`) e integrar as referências aos tools do MCP. A evidência atual é textual (sem coordenadas na imagem renderizada).
