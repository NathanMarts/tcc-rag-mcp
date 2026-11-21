# EmbeddingProvider — primeiro incremento do TCC-09

**Status:** contrato e testes unitários publicados no GitHub; execução/CI ainda pendentes.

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

- Implementar o adaptador `OpenAIEmbeddingProvider` e testes com respostas HTTP simuladas, incluindo falhas/retries/rate limiting.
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
