# Modelo de dados — proposta inicial para discussão

**Status:** Draft — não aprovado.  
**Backlog:** TCC-04.

## Objetivo
Representar documentos PDF, páginas originais, processamento versionado, chunks que podem atravessar páginas e embeddings, com rastreabilidade.

## Entidades propostas

| Entidade | Responsabilidade | Campos candidatos |
| --- | --- | --- |
| Document | Registro do PDF original e origem | id, title, source_url, storage_key, sha256, created_at |
| Page | Texto extraído por página do PDF | id, document_id, number, content |
| ProcessingRun | Execução/versionamento de extração e chunking | id, document_id, status, strategy, chunk_size, overlap, unit, extractor_version, started_at, finished_at |
| Chunk | Fragmento de texto gerado em uma execução | id, processing_run_id, index, content |
| ChunkSpan | Correspondência entre trechos de um chunk e páginas de origem | chunk_id, page_id, page_start_offset, page_end_offset, chunk_start_offset, chunk_end_offset |
| ChunkEmbedding | Vetor associado a chunk e modelo | chunk_id, model_id, dimensions, vector, created_at |

## Diagrama conceitual

```mermaid
erDiagram
  Document ||--o{ Page : contains
  Document ||--o{ ProcessingRun : processed_as
  ProcessingRun ||--o{ Chunk : produces
  Chunk ||--o{ ChunkSpan : mapped_by
  Page ||--o{ ChunkSpan : referenced_by
  Chunk ||--o{ ChunkEmbedding : represented_by
```

## Pontos importantes

1. Um chunk de duas páginas tem pelo menos dois registros ChunkSpan, preservando intervalos de texto; o campo `page_number` isolado não seria suficiente.
2. Não fazer a identidade dos chunks depender de número de página, pois eles podem atravessar páginas.
3. Versões de extração podem produzir textos de página diferentes; para reprocessamento com extratores diferentes, Page deve ser associada à execução ou versão de extração. A estrutura acima é **conceitual e ainda precisa resolver isso**, antes do esquema físico.
4. Considerar um índice ativo por documento; transições READY/FAILED devem evitar publicar um conjunto parcialmente indexado.
5. Confirmar se vale persistir vetor diretamente no chunk na V0 ou em entidade separada. A separação ajuda a comparar modelos; a primeira opção simplifica o esquema.
6. Hash SHA-256 é útil para detectar arquivos idênticos, mas não substitui controle de versões e origem.

## Decisões abertas para discussão

- **Granularidade de versionamento:** um ProcessingRun só para chunking/indexação ou versionar também a extração de páginas?
- **Rastreabilidade:** modelar ChunkSpan desde a V0 (proposta) ou começar com página inicial/final e ampliar depois?
- **Embeddings:** uma representação ativa por chunk na V0 ou várias simultâneas?

Esta proposta não é uma ADR aprovada nem migração Prisma.
