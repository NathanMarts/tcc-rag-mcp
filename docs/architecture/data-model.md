# Modelo de dados — proposta evolutiva para discussão

**Status:** Draft — modelo físico ainda não aprovado.  
**Backlog:** TCC-04.  
**Decisões aprovadas:** manter `ProcessingRun` e histórico de execuções na V0 (18/11/2026); separar `ExtractionRun` e `ProcessingRun`, preservando versões de páginas extraídas (19/11/2026).

## Objetivo

Modelar PDFs públicos, extrações de páginas, processamento/indexação, chunks multipágina e embeddings preservando rastreabilidade e capacidade de reexecutar experimentos.

## Proposta atual (a validar)

**Aprovado:** separar a extração de texto do processamento dos chunks, porque diferentes versões/configurações de extrator podem produzir textos de páginas distintos. Cada `Page` pertence a uma `ExtractionRun` específica; cada `ProcessingRun` referencia uma `ExtractionRun` imutável e pode reutilizar suas páginas.

| Entidade | Papel | Campos candidatos |
| --- | --- | --- |
| Document | Identidade e origem do PDF original | id, title, source_url, storage_key, sha256, created_at, active_processing_run_id? |
| ExtractionRun | Versão/configuração de extração do PDF | id, document_id, extractor_name, extractor_version, options_json, status, started_at, finished_at |
| Page | Texto de uma página em uma extração específica | id, extraction_run_id, number, content, content_hash |
| ProcessingRun | Execução de chunking/indexação sobre extração definida | id, extraction_run_id, strategy, chunk_size, overlap, unit, strategy_version, status, started_at, finished_at |
| Chunk | Fragmento gerado por uma execução | id, processing_run_id, chunk_index, content |
| ChunkSpan | Referência exata aos intervalos de texto das páginas de origem | chunk_id, page_id, page_start_offset, page_end_offset, chunk_start_offset, chunk_end_offset |
| ChunkEmbedding | Representação vetorial e identidade/configuração do modelo | id, chunk_id, model_id, dimensions, embedding, created_at |

## Diagrama conceitual

```mermaid
erDiagram
  Document ||--o{ ExtractionRun : has
  ExtractionRun ||--o{ Page : produces
  ExtractionRun ||--o{ ProcessingRun : feeds
  ProcessingRun ||--o{ Chunk : produces
  Chunk ||--o{ ChunkSpan : mapped_by
  Page ||--o{ ChunkSpan : referenced_by
  Chunk ||--o{ ChunkEmbedding : represented_by
```

## Exemplo

Uma extração do documento produz páginas 1 a 20. Dois ProcessingRuns podem reutilizar essas páginas para chunking com 512 e 1024 tokens sem alterar os dados da extração. Cada execução produz seus próprios chunks e embeddings.

## Invariantes e preocupações

1. Um `ChunkSpan` deve apontar para páginas geradas pela mesma extração referenciada pelo ProcessingRun do chunk.
2. Offsets precisam ter uma convenção explícita (por exemplo, início inclusivo e fim exclusivo, sobre texto normalizado e com mapeamento à página original); observar que offsets de JavaScript usam unidades UTF-16, não necessariamente caracteres Unicode.
3. Guardar `strategy_version`, parâmetros de chunking e `model_id` com dimensões e configuração. Mudar modelo não torna vetores antigos comparáveis diretamente.
4. Overlap pode replicar partes do mesmo texto em chunks adjacentes; isso não significa criar novas páginas.
5. Falhas de extração ou indexação não devem expor execuções incompletas como prontas para busca.
6. Uma busca padrão deve selecionar uma versão ativa e pronta por documento, não misturar execuções. A ativação deve ser atômica e ocorrer após conclusão bem-sucedida.
7. O histórico requer política futura de retenção e limpeza para evitar crescimento indefinido de embeddings.
8. Há duas alternativas para versão ativa: ponteiro `active_processing_run_id` em Document ou tabela de ativação por documento/corpus. Ainda não decidido.
9. Para executar distintos modelos sobre os mesmos chunks, `ChunkEmbedding` separado é uma opção flexível; o banco pgvector exige dimensionamento/índices coerentes por modelo. O esquema físico será definido depois.

## Decisões pendentes

- **A:** **Aprovado** — versionar páginas por `ExtractionRun`, com histórico preservado.
- **B:** usar `ChunkSpan` com offsets desde a V0 ou um mapeamento simplificado.
- **C:** embeddings separados por modelo ou vetor diretamente em `Chunk`.
- **D:** controle de versão ativa e visibilidade para consultas, inclusive durante reprocessamento.

Este documento é uma proposta evolutiva e não constitui aprovação das decisões A–D nem uma migração Prisma.

## Invariantes confirmadas em 19/11/2026

- Cada `Document` pode ter múltiplas `ExtractionRun`.
- Cada `Page` pertence a uma única `ExtractionRun`, com unicidade de (`extraction_run_id`, `number`).
- Cada `ProcessingRun` referencia uma única `ExtractionRun`, e seus chunks derivam apenas das páginas dessa extração.
- Não alterar o texto de páginas históricas em uso; reextração cria nova `ExtractionRun` e novas `Page`.
- Uma extração incompleta ou falha não pode ser usada para publicar novos índices como prontos.
- O desenho físico dos offsets `ChunkSpan`, política de seleção da execução ativa e modelagem de `ChunkEmbedding` seguem em discussão.

## Opções para a próxima decisão — ChunkSpan

1. **Intervalos exatos por página (recomendado):** manter `ChunkSpan` como tabela de origem por chunk, com offsets sobre o texto extraído e referência à `Page` de uma `ExtractionRun` específica. Exige mapear transformações durante normalização/chunking.
2. **Páginas inicial/final:** menor custo de implementação, mas não localiza precisamente o trecho e enfraquece auditoria da citação.
3. **Texto de evidência + páginas:** alternativa intermediária; pode ser ambígua quando o texto se repete, sofre normalização ou cruza páginas.

Nenhuma destas três opções de rastreabilidade foi aprovada nesta atualização.
