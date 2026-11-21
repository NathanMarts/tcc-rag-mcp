# EmbeddingProvider — primeiro incremento do TCC-09

**Status:** adaptador e contrato validados (27 unitários); persistência pgvector validada (10 testes de integração) com lint/build e CI verdes em 21/11/2026. Orquestração de geração em lotes publicada, aguardando testes locais/CI.

## Decisão existente

A [ADR-006](../adr/006-embedding-provider.md) aprova `text-embedding-3-small` da OpenAI com dimensão padrão **1536** na V0. O domínio deve depender do contrato `EmbeddingProvider`, não diretamente do SDK do fornecedor.

## Arquivos

- `src/embeddings/embedding-provider.ts`: contrato `EmbeddingProvider`, identificador do modelo e constante `V0_EMBEDDING_MODEL`.
- `src/embeddings/embedding.service.ts`: valida entrada/saída para documentos em lote e consulta individual.
- `test/unit/embedding.service.spec.ts`: provedores falsos determinísticos e casos de sucesso/falha.

## Invariantes do contrato

1. `embedDocuments(texts)` devolve exatamente um vetor por texto, **na mesma ordem**. O serviço rejeita quantidade inesperada.
2. `embedQuery(text)` devolve um vetor, usando a operação específica de consultas prevista na ADR.
3. Texto vazio ou composto somente de espaços é rejeitado antes de fazer chamadas externas.
4. Cada vetor deve possuir exatamente `model.dimensions` valores numéricos finitos. `NaN`, `Infinity` e dimensões incorretas são rejeitados.
5. O modelo expõe identidade `provider`, `modelName` e `dimensions`. A configuração persistente completa (inclusive hash e parâmetros relevantes) será tratada ao integrar `EmbeddingModel`.
6. Nenhuma chave de API é adicionada ao GitHub. Os testes desta etapa **não acessam a OpenAI** nem têm custo de tokens.

## Próximos incrementos

- Validar o adaptador `OpenAIEmbeddingProvider` e seus testes HTTP simulados, incluindo falhas/retries/rate limiting.
- Definir limites de lote, política de retry, observabilidade e tratamento de custos.
- Persistir o identificador `EmbeddingModel` e vetores em `ChunkEmbedding` (pgvector), sem misturar versões/modelos distintos.
- Gerar embeddings em processamento assíncrono e validar E2E sem API externa.

## Validação local

```powershell
git pull origin main
npm run lint
npm run build
npm run test:unit
```

Esperado: sete testes unitários novos, somando **18** se todos os onze anteriores continuarem passando. Os resultados exatos só serão confirmados após a execução e a CI.

## Segundo incremento — adaptador OpenAI HTTP

Arquivo: `src/embeddings/openai-embedding.provider.ts`.

- Implementação em TypeScript com `fetch` nativo do Node; nenhuma dependência npm adicional.
- Utiliza `POST https://api.openai.com/v1/embeddings` e envia `model: "text-embedding-3-small"`, `dimensions: 1536`, `encoding_format: "float"` e `input` com os textos.
- Usa `OPENAI_API_KEY` **somente no backend**, por variável de ambiente. Não expor essa chave em código, logs, commits ou testes; nos testes é sempre uma chave fictícia.
- Decodifica a resposta conforme os campos `model`, `data[].index` e `data[].embedding`, validando ordem, contagem, finitude e 1536 posições de cada vetor.
- Limite inicial conservador de **100 textos por chamada**. Um batching inteligente para coleções maiores entrará no fluxo assíncrono, em outra etapa.
- Até 3 tentativas para HTTP 408, 429 e 5xx, respeitando `Retry-After` e backoff exponencial com pequena variação. Não repetir 401, erros de quota/billing ou respostas malformadas.
- Se o `Retry-After` pedido pelo servidor exceder o limite configurado (padrão: 30s), devolve erro para coordenação externa, sem ignorar a espera.
- Timeout padrão por requisição: 20 segundos. Erros de rede não recebem retry interno adicional nesta versão.
- `fetcher` e `sleep` são injetáveis por parâmetros do construtor; **testes não fazem requisições externas**.

### Testes publicados — pendentes de confirmação

`test/unit/openai-embedding.provider.spec.ts` adiciona 9 testes para request HTTP, ordem pelo índice, rate limit, 503, falhas permanentes, limites, dados malformados e configuração.

### Referências oficiais

- OpenAI Embeddings API: https://developers.openai.com/api/reference/resources/embeddings/methods/create
- Rate limits e Retry-After: https://developers.openai.com/api/docs/guides/rate-limits

### Validação

```powershell
git pull origin main
npm run lint
npm run build
npm run test:unit
```

Se todos passarem, o total esperado será **27 testes unitários**. Ainda não implementamos persistência em `ChunkEmbedding`, controle de custos nem geração automática no worker.

## Terceiro incremento — armazenamento de vetores (TCC-10)

Arquivo: `src/embeddings/chunk-embedding-storage.service.ts`.

- A API interna `saveRun(processingRunId, model, entries)` **não chama a OpenAI** e recebe os vetores já gerados.
- Recebe exatamente um vetor para cada chunk de uma `ProcessingRun` em status `READY`. Rejeita lote incompleto, identificadores duplicados, chunks de outra execução e valores NaN/Infinity/fora do alcance de float32.
- Para a V0, só aceita **1536 dimensões**, compatíveis com a coluna existente `vector(1536)`; outros tamanhos exigem evolução de schema.
- Registra `EmbeddingModel` com `provider`, `modelName`, `dimensions` e hash SHA-256 estável da configuração sem credenciais. O mesmo modelo/configuração pode ser reutilizado entre execuções.
- Grava `ChunkEmbedding` usando SQL parametrizado (`$executeRaw`), pois Prisma declara `embedding` como `Unsupported("vector(1536)")`.
- Serializa gravações concorrentes sobre a mesma ProcessingRun com `SELECT ... FOR UPDATE` e usa uma transação para inserir todos os vetores ou nenhum.
- **Não sobrescreve** embeddings persistidos para a mesma combinação chunk/modelo. Outro modelo pode ter vetores independentes sobre os mesmos chunks.
- Não altera `Document.activeProcessingRunId`; a ativação será implementada quando todas as condições de indexação estiverem definidas.

### Testes de integração publicados (a validar)

`test/integration/chunk-embedding-storage.integration.spec.ts` inclui três testes:

1. Gravação real em `vector(1536)`, leitura tipada via `embedding::text` e verificação de metadata.
2. Rejeição de lotes incompletos, valores inválidos e execução ainda não READY, sem escrita parcial.
3. Proteção contra sobrescrita de um modelo e persistência paralela de vetores para outro modelo.

### Validação local

Configure **apenas o banco de testes** (`tcc_test`, porta `55433`) e execute:

```powershell
git pull origin main
npm run lint
npm run build
npm run test:integration
```

Com esses três novos cenários, o resultado esperado é **10 testes de integração**. Este incremento não adiciona jobs ou endpoint de indexação e não usa chaves de API.

## Quarto incremento — coordenação da geração a partir de chunks

Arquivos:
- `src/embeddings/embedding-model-identity.ts`: representação estável e sem credenciais da identidade/configuração do modelo, compartilhada entre a consulta de embeddings já existentes e a persistência.
- `src/embeddings/chunk-embedding-generation.service.ts`: coordena leitura de chunks, geração de embeddings e persistência.

Fluxo de `generate(processingRunId)`:

1. Verifica que a `ProcessingRun` existe e está `READY`, e carrega seus chunks em ordem de `chunkIndex`.
2. Confere se o modelo/configuração **já possui embeddings para todos os chunks**; nesse caso retorna o resultado reutilizado sem chamada ao provedor. Se houver só parte dos chunks, rejeita para revisão.
3. Divide os textos em lotes sequenciais de até **100** e chama `EmbeddingService.embedDocuments`, que valida a quantidade/ordem/dimensões.
4. Somente depois de todos os lotes gerados chama `ChunkEmbeddingStorageService.saveRun`, que faz persistência transacional de tudo ou nada.

Os **7 novos testes unitários** usam provedor falso, não utilizam `OPENAI_API_KEY`, não fazem chamadas externas e não criam dados reais.

**Observações:** sem lock distribuído abrangendo as chamadas pagas, execuções simultâneas podem gerar custos duplicados antes de chegarem à transação de persistência. O serviço ainda **não é executado pelo worker** e não é endpoint HTTP; as próximas entregas introduzirão fila específica e testes E2E com um provedor injetado/simulado. Não implementar ativação de versão ativa do documento até garantir cobertura total dos embeddings.

### Validação desta etapa

```powershell
git pull origin main
npm run lint
npm run build
npm run test:unit
npm run test:integration
```

Esperado: **34 testes unitários** (27 anteriores + 7 novos) e **10 testes de integração**. A implementação nova não realiza chamadas pagas durante testes.

## Quinto incremento — execução assíncrona com BullMQ (publicado, pendente validação)

Arquivos: `embedding-provider.token.ts`, `embedding.processor.ts`, `embeddings-worker.module.ts`, `embedding-queue.service.ts`, `embedding.controller.ts` e `embeddings-api.module.ts`.

- A fila `document-embeddings` executa `generate-embeddings` no worker; `processingRunId` identifica o job, evitando duplicações simples.
- `POST /processings/:processingRunId/embeddings` pede a indexação e `GET /processings/:processingRunId/embeddings` expõe progresso (estado BullMQ, número de chunks, número de vetores, `indexed`).
- A API **não inicia jobs pagos por padrão**. Exige `EMBEDDING_JOBS_ENABLED=true` no ambiente; o worker instancia o adaptador OpenAI apenas ao executar uma solicitação. A chave `OPENAI_API_KEY` fica exclusivamente no ambiente do worker.
- O teste E2E injeta um `EmbeddingProvider` fictício com vetor determinístico de 1536 dimensões. Garante que upload → extração → chunking → fila → geração → pgvector funciona sem uso da OpenAI.
- A `ProcessingRun.status` continua representando o **chunking** e permanece `READY` após a geração; o estado de indexação é separado e observado por contagem de vetores e estado BullMQ.
- O job configura até 3 tentativas com backoff. Uma indexação completa existente é reutilizada; processamento parcial é bloqueado para investigação.

### Segurança e limites

Este protótipo ainda **não possui autenticação nos endpoints**. Não configurar `EMBEDDING_JOBS_ENABLED=true` em uma API pública sem limitar acesso, autenticar usuários e limitar custos. A política de limite total de tokens e orçamento ainda não foi implementada.

A persistência dos embeddings é transacional, porém uma nova execução concorrente pode gerar chamadas externas duplicadas antes de tentar salvar os vetores. Jobs marcados como failed podem exigir recuperação/manual reenqueue; a V0 ainda não garante entrega exatamente uma vez nem reconciliação de filas perdidas.

### Validação do incremento

Com `DATABASE_URL` e `REDIS_*` apontando somente aos serviços de **teste**, executar:

```powershell
git pull origin main
npm run lint
npm run build
npm run test:unit
npm run test:integration
npm run test:e2e
```

Esperado: **39 unitários, 10 integração e 1 E2E**, que agora inclui indexação com provedor simulado. Não é necessário definir `OPENAI_API_KEY` para executar os testes. Aguardamos confirmação dos testes e GitHub Actions antes de concluir TCC-31.
