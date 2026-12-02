# Modelo de dados — decisões e evolução

**Status:** modelo físico implementado em `prisma/schema.prisma` e migrations. Este documento registra o histórico conceitual das decisões; algumas seções abaixo preservam linguagem de proposta anterior e não substituem o schema atual.  
**Backlog:** TCC-04.  
**Decisões aprovadas:** manter `ProcessingRun` e histórico de execuções na V0 (18/11/2026); separar `ExtractionRun` e `ProcessingRun`, preservando versões de páginas extraídas (19/11/2026); adotar `ChunkSpan` com offsets por página na V0 (19/11/2026); separar `EmbeddingModel` e `ChunkEmbedding` na V0 (19/11/2026); manter `Document.activeProcessingRunId` com ativação transacional, rollback e seleção explícita nos experimentos (19/11/2026).

## Objetivo

Modelar PDFs públicos, extrações de páginas, processamento/indexação, chunks multipágina e embeddings preservando rastreabilidade e capacidade de reexecutar experimentos.

## Proposta atual (a validar)

**Aprovado:** separar a extração de texto do processamento dos chunks, porque diferentes versões/configurações de extrator podem produzir textos de páginas distintos. Cada `Page` pertence a uma `ExtractionRun` específica; cada `ProcessingRun` referencia uma `ExtractionRun` imutável e pode reutilizar suas páginas.

| Entidade | Papel | Campos candidatos |
| --- | --- | --- |
| Document | Identidade e origem do PDF original | id, title, source_url, storage_key, sha256, created_at, active_processing_run_id |
| ExtractionRun | Versão/configuração de extração do PDF | id, document_id, extractor_name, extractor_version, options_json, status, started_at, finished_at |
| Page | Texto de uma página em uma extração específica | id, extraction_run_id, number, content, content_hash |
| ProcessingRun | Execução de chunking/indexação sobre extração definida | id, extraction_run_id, strategy, chunk_size, overlap, unit, strategy_version, status, started_at, finished_at |
| Chunk | Fragmento gerado por uma execução | id, processing_run_id, chunk_index, content |
| ChunkSpan | Referência exata aos intervalos de texto das páginas de origem | chunk_id, page_id, page_start_offset, page_end_offset, chunk_start_offset, chunk_end_offset |
| EmbeddingModel | Identidade/configuração de um modelo de embeddings | id, provider, model_name, dimensions, configuration_json, created_at |
| ChunkEmbedding | Representação vetorial de um chunk sob configuração de modelo específica | id, chunk_id, embedding_model_id, embedding, created_at |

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
  EmbeddingModel ||--o{ ChunkEmbedding : generates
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
8. **Aprovado:** ponteiro opcional `active_processing_run_id` em Document; ativação explícita, curta e transacional, após validar que a execução READY pertence ao documento e contém os embeddings exigidos. Preservar execuções antigas para rollback.
9. **Aprovado:** `ChunkEmbedding` separado de `Chunk` e associado a `EmbeddingModel` com configuração identificável. O banco pgvector exige dimensionamento/índices coerentes por modelo. O esquema físico será definido depois.

## Decisões pendentes

- **A:** **Aprovado** — versionar páginas por `ExtractionRun`, com histórico preservado.
- **B:** **Aprovado** — usar `ChunkSpan` com offsets por página desde a V0.
- **C:** **Aprovado** — separar `EmbeddingModel` e `ChunkEmbedding`, com suporte conceitual a múltiplas representações por chunk.
- **D:** **Aprovado** — ponteiro `activeProcessingRunId` em `Document`, ativação transacional e rollback; experimentos selecionam versões explicitamente.

Este documento é uma proposta evolutiva: decisões A, B, C e D aprovadas; detalhes físicos e operacionais continuam em revisão. Ainda não é uma migração Prisma.

## Invariantes confirmadas em 19/11/2026

- Cada `Document` pode ter múltiplas `ExtractionRun`.
- Cada `Page` pertence a uma única `ExtractionRun`, com unicidade de (`extraction_run_id`, `number`).
- Cada `ProcessingRun` referencia uma única `ExtractionRun`, e seus chunks derivam apenas das páginas dessa extração.
- Não alterar o texto de páginas históricas em uso; reextração cria nova `ExtractionRun` e novas `Page`.
- Uma extração incompleta ou falha não pode ser usada para publicar novos índices como prontos.
- O uso de `ChunkSpan` com offsets por página está aprovado; a convenção técnica de offsets e como preservar o mapeamento de normalização serão detalhadas na implementação. A versão ativa será identificada por `Document.activeProcessingRunId`, com mudança transacional; a separação `EmbeddingModel`/`ChunkEmbedding` foi aprovada.

## Alternativas consideradas — ChunkSpan

1. **Intervalos exatos por página (recomendado):** manter `ChunkSpan` como tabela de origem por chunk, com offsets sobre o texto extraído e referência à `Page` de uma `ExtractionRun` específica. Exige mapear transformações durante normalização/chunking.
2. **Páginas inicial/final:** menor custo de implementação, mas não localiza precisamente o trecho e enfraquece auditoria da citação.
3. **Texto de evidência + páginas:** alternativa intermediária; pode ser ambígua quando o texto se repete, sofre normalização ou cruza páginas.

**Decisão aprovada:** alternativa 1 — intervalos de origem por página com `ChunkSpan` na V0. As alternativas 2 e 3 foram consideradas, mas não escolhidas.

### Contrato mínimo de rastreabilidade aprovado

- `ChunkSpan` referencia o `Chunk` e uma `Page` da mesma `ExtractionRun` que alimentou o `ProcessingRun` do chunk.
- Registra `page_start_offset`, `page_end_offset`, `chunk_start_offset` e `chunk_end_offset`, com intervalos não vazios e término exclusivo.
- Permite múltiplos spans ordenados para um único chunk, incluindo trechos que atravessam páginas e regiões descontínuas.
- O pipeline precisa preservar o vínculo com o texto extraído quando normalizar espaços, quebras de linha ou hifenização; não basta procurar o fragmento pela primeira ocorrência de substring.
- Testar extração, normalização, overlap e Unicode, e verificar reconstrução dos trechos e referência à página correta.
- Esta decisão diz respeito à proveniência **textual**, não às coordenadas visuais do PDF para realce na tela.

## Decisão aprovada — EmbeddingModel e ChunkEmbedding separados

- Um `Chunk` preserva o conteúdo textual independentemente dos vetores.
- `EmbeddingModel` identifica provedor, nome do modelo, dimensão e configuração relevante (por exemplo, parâmetros de dimensionalidade, versão ou variante de instrução de entrada).
- `ChunkEmbedding` referencia o chunk e a configuração de modelo utilizada; conceito permite diferentes embeddings para o mesmo chunk.
- Na V0, o modelo aprovado pela ADR-006 é `text-embedding-3-small` com 1536 dimensões padrão.
- Não misturar vetores de modelos/configurações distintos numa busca. O embedding da pergunta deve ser gerado com a mesma configuração do conjunto pesquisado.
- Considerar unicidade de (`chunk_id`, `embedding_model_id`) quando uma linha representa uma única geração determinística daquele par. Se forem preservadas tentativas/versões distintas de geração, sua identidade precisará ser incluída na chave lógica.
- A modelagem conceitual **não define** como materializar múltiplas dimensões no pgvector. Na V0, uma coluna `vector(1536)` é candidata para o modelo inicial; suportar outras dimensões pode exigir tabelas/colunas ou índices parciais apropriados.
- A operação de reindexação deve preservar o histórico e não expor embeddings de execução incompleta na busca padrão.

## Decisão aprovada — Versão ativa de consultas

- `Document.activeProcessingRunId` é opcional enquanto nenhum processamento válido tiver sido publicado.
- Ativação explícita: bloquear/validar a linha do documento, conferir pertença da execução ao documento, status READY e cobertura completa de embeddings para o modelo selecionado; atualizar o ponteiro em uma transação.
- Reprocessamentos nunca substituem automaticamente a versão ativa; podem coexistir e falhar sem afetar consultas existentes.
- Uma consulta fixa a versão ativa ao iniciar o fluxo e usa o mesmo `processingRunId` e `embeddingModelId` em todas as etapas para evitar mistura durante a ativação concorrente.
- Rollback de versão = nova ativação transacional de execução READY anterior; não confundir com rollback de uma transação SQL.
- Experimentos selecionam explicitamente uma execução e um modelo; não modificam o ponteiro padrão.
- No schema Prisma, a relação `Document.activeProcessingRun` terá FK opcional. A invariância de que a execução pertence ao mesmo documento deve ser validada no serviço/transação ou reforçada por restrição SQL adicional.
- **Ponto técnico pendente:** o ponteiro sozinho não determina qual EmbeddingModel pesquisar se futuramente houver múltiplos modelos completos por execução. Na V0 usar o modelo único aprovado pela ADR-006; em evolução, adicionar seleção de contexto/modelo sem misturar conjuntos.

## Próxima etapa — schema.prisma

Criar um esquema inicial de PostgreSQL/Prisma com os oito modelos conceituais e as relações aprovadas; ele será um rascunho técnico sujeito a validação, migrations e teste de constraints. O schema isolado não implementa validação de READY, ativação transacional, unicidade trans-extractions e busca vetorial. Essas invariantes exigirão serviços SQL/transações/testes.
