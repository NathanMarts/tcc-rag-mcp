# EmbeddingProvider — primeiro incremento do TCC-09

**Status:** contrato validado localmente (18/18 unitários e lint verde em 21/11/2026). Adaptador HTTP da OpenAI e nove novos testes publicados, aguardando validação local/CI.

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
