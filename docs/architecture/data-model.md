# Modelo de dados — estado implementado da V0

A **fonte de verdade do modelo físico** é [`prisma/schema.prisma`](../../prisma/schema.prisma), com migrations em `prisma/migrations/`. Este documento explica responsabilidades, relações e invariantes; não é um schema alternativo.

## Entidades e relações

| Entidade | Responsabilidade na V0 |
| --- | --- |
| `Document` | Identidade e origem do PDF, hash SHA-256, `storageKey` e ponteiro `activeProcessingRunId` |
| `ExtractionRun` | Tentativa/versão de extração, estado, extrator, parâmetros e histórico de erros |
| `Page` | Texto extraído de uma página, vinculado a uma extração específica |
| `ProcessingRun` | Execução de chunking, identidade da estratégia, tamanho/overlap, estado e parâmetros |
| `Chunk` | Trecho textual ordenado produzido por uma `ProcessingRun` |
| `ChunkSpan` | Intervalos reversíveis do chunk nas páginas de origem (offsets UTF-16) |
| `EmbeddingModel` | Identidade do provedor, modelo, dimensões e hash da configuração |
| `ChunkEmbedding` | Vetor de um chunk produzido para um modelo/configuração |

```mermaid
erDiagram
  Document ||--o{ ExtractionRun : possui
  ExtractionRun ||--o{ Page : produz
  ExtractionRun ||--o{ ProcessingRun : alimenta
  ProcessingRun ||--o{ Chunk : gera
  Chunk ||--o{ ChunkSpan : localiza
  Page ||--o{ ChunkSpan : referencia
  Chunk ||--o{ ChunkEmbedding : representa
  EmbeddingModel ||--o{ ChunkEmbedding : identifica
```

O `Document` também mantém um ponteiro opcional para a `ProcessingRun` **publicada**, que deve pertencer ao próprio documento.

## Invariantes essenciais

1. Uma `Page` pertence a uma única `ExtractionRun`; o número da página é único dentro da execução.
2. Cada `ProcessingRun` referencia somente uma `ExtractionRun`; seus chunks devem apontar para páginas dessa mesma extração via `ChunkSpan`.
3. Offsets de página e chunk utilizam unidades **UTF-16**, com início inclusivo e fim exclusivo. A recuperação valida a reconstrução do texto e a relação correta entre spans, páginas e chunks.
4. `ProcessingRun.status = READY` confirma **chunking pronto**, não garante que todos os embeddings já estejam armazenados.
5. Só pode ser publicada uma versão `READY` que pertença ao documento e contenha todos os embeddings do modelo V0, cuja ativação é protegida por transação. Em caso de falha, a versão ativa anterior não é substituída.
6. A busca global seleciona somente versões ativas, com extrações prontas e embeddings completos compatíveis. As versões históricas ficam disponíveis para inspeção e recuperação controlada, mas não para consulta MCP padrão.
7. Um `ChunkEmbedding` é único por par `(chunkId, embeddingModelId)`; na V0 o modelo usado é `text-embedding-3-small`, de **1.536 dimensões**.

O schema e as migrations garantem chaves estrangeiras e restrições estruturais. **Regras entre múltiplas tabelas**, como pertencer ao documento correto ou publicar apenas índices completos, são verificadas nos serviços e testes; não devem ser atribuídas somente à FK.

## Por que manter histórico?

`ExtractionRun` e `ProcessingRun` registram falhas e reprocessamentos e permitem publicar uma nova versão sem perder a anterior. Essa escolha **acrescenta complexidade**, mas tem motivação operacional além de experimentos científicos.

Não há obrigação de executar várias estratégias ou vários modelos de embeddings no TCC. Comparações extensas ficaram fora da V0. A retenção e limpeza de versões antigas ainda exigem uma política futura.

## Verificação e documentação complementar

- [Decisões arquiteturais](../adr/README.md) e [publicação de versões](active-processing-run.md).
- [Extração](pdf-extraction.md), [chunking](chunking.md) e [busca](semantic-search.md).
- [Regras e limites do schema](../../prisma/README.md), testes em `test/integration`.
