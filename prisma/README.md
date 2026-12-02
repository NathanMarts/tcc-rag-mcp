# Prisma e pgvector — modelo físico V0

O schema [`schema.prisma`](schema.prisma) e a migration inicial em `migrations/` já estão implementados, validados e cobertos por testes na CI com PostgreSQL/pgvector.

- Prisma ORM 7 com `prisma.config.ts` na raiz e `DATABASE_URL` em `.env`.
- Cliente gerado em `src/generated/prisma` (não versionado).
- PostgreSQL 17 + extensão `vector`; a coluna dos embeddings usa `Unsupported("vector(1536)")`.
- Inserção e ranking vetorial utilizam SQL tipado/parametrizado; a V0 trabalha com `text-embedding-3-small`, 1.536 dimensões.

## Aplicar e verificar em ambiente local

```powershell
docker compose up -d
npx prisma validate
npx prisma migrate deploy
npm run build
```

**Nunca execute migrations ou testes que escrevem dados contra o banco do benchmark sem backup.** Testes de integração/E2E utilizam serviços de teste isolados na CI.

## Invariantes que exigem lógica de aplicação

1. O ponteiro `Document.activeProcessingRunId` deve apontar para uma versão do próprio documento, cujo chunking e extração estejam `READY` e cujo índice esteja completo. A FK isolada não verifica essa relação transitiva.
2. Cada `ChunkSpan` deve apontar a uma `Page` da mesma `ExtractionRun` que produziu o chunk. A busca verifica proveniência e offsets UTF-16.
3. A ativação de uma versão é transacional, serializada por lock do documento, sem misturar versões parcialmente processadas.
4. `ChunkEmbedding` é único por `(chunkId, embeddingModelId)`; isso impede duplicações, mas **não** prova que todos os chunks possuem embeddings.
5. O vetor físico da V0 é `vector(1536)`; outro tamanho exige mudança de representação/migration. Não é parte do escopo obrigatório atual.
6. O banco mantém versões anteriores para inspeção/rollback explícito. A política futura de retenção/remoção deve respeitar a versão ativa e suas dependências.

O estado `ProcessingRun.READY` representa **chunks gravados**, e não a indexação completa dos embeddings. As regras de publicação estão em [docs/architecture/active-processing-run.md](../docs/architecture/active-processing-run.md), e o desenho das entidades em [docs/architecture/data-model.md](../docs/architecture/data-model.md).

**Cuidado:** rollback de versão documental não equivale a reverter uma migration do banco.
