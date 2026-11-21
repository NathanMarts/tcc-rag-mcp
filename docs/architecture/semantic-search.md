# TCC-11 — Busca semântica (primeiro incremento)

**Status:** serviço de busca e testes publicados em 21/11/2026; aguardando confirmação local e GitHub Actions.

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
