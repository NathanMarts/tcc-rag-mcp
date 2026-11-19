# Prisma — proposta inicial de persistência da V0

> **Status: rascunho técnico não executado.** O arquivo [schema.prisma](schema.prisma) está versionado, mas ainda não passou por `prisma validate`, migrações nem testes em PostgreSQL. Não interpretar como banco pronto.

## Base adotada

- Modelo conceitual aprovado: [docs/architecture/data-model.md](../docs/architecture/data-model.md).
- Este esboço usa sintaxe de **Prisma ORM 7** com `prisma.config.ts` na raiz. **Versão do ORM ainda precisa ser fixada** antes de começar a implementação; versões posteriores podem oferecer integração pgvector diferente.
- Prisma Client gerado em `src/generated/prisma` (caminho provisório; ajustar quando a estrutura NestJS estiver pronta).
- As tabelas guardam IDs UUID, metadados e histórico de extração/processamento.
- `ChunkEmbedding.embedding` usa `Unsupported("vector(1536)")`: para a abordagem Prisma 7, habilitar extensão `vector` e ajustar migration manualmente com `CREATE EXTENSION IF NOT EXISTS vector`; inserts e consultas vetoriais exigem SQL apropriado.

## Regras importantes que o schema sozinho NÃO garante

1. **Ativação:** `Document.activeProcessingRunId` deve apontar para `ProcessingRun` do mesmo documento, com extração e embeddings completos, status READY; usar transação e lock ou atualização condicional. FK isolada não garante a pertença via `ExtractionRun`.
2. **Rastreabilidade:** `ChunkSpan.pageId` deve pertencer à mesma `ExtractionRun` vinculada a `Chunk.processingRun`; verificar no backend ou implementar restrições adicionais.
3. **Offsets:** início inclusivo, fim exclusivo, com `start >= 0` e `end > start`; checks SQL e testes de normalização/Unicode ainda pendentes.
4. **Embbeddings:** exigir exatamente um embedding válido por chunk para o modelo ativado; `@@unique([chunkId, embeddingModelId])` evita duplicidade, não prova cobertura.
5. **Dimensões:** `vector(1536)` atende à V0 e não suporta diretamente modelos de outras dimensões na mesma coluna; evolução requer outro desenho físico ou índices adequados.
6. **Integridade de processamento:** não publicar resultados parciais; retries BullMQ devem ser idempotentes e associar os registros à execução.
7. **Rollback de versão:** reativar explicitamente um ProcessingRun READY antigo, sem apagar o histórico.
8. **Consultas experimentais:** sempre filtrar por `processingRunId` e `embeddingModelId` explícitos, sem alterar `activeProcessingRunId`.

## Próximas validações

1. Escolher e fixar versões Node, Prisma e pacote driver/adapter.
2. Preparar Docker Compose (PostgreSQL com pgvector + Redis).
3. Executar `prisma format`, `prisma validate` e gerar a primeira migration.
4. Inspecionar o SQL gerado e acrescentar extensão, constraints e índices vetoriais adequados.
5. Testar inserção/consulta vetorial, processamentos concorrentes e ativação/rollback sob transação.
6. Fazer o serviço de recuperação selecionar consistentemente execução e modelo.

**Nota:** a reversão de uma migração de banco é diferente de ativar uma versão anterior do documento.
