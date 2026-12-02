# Chunking com rastreabilidade — estado atual da V0

**Estratégia:** `RecursiveCharacterChunkingStrategy`, injetada por `CHUNKING_STRATEGY` no NestJS. O algoritmo é independente de banco e não exige uma biblioteca de chunking de terceiros. Veja [ADR-007](../adr/007-recursive-chunking.md).

## Entradas e saída

O contrato `ChunkingStrategy` recebe páginas extraídas da **mesma `ExtractionRun`** e `{ chunkSize, chunkOverlap, unit: "CHARACTER" }`. A configuração utilizada no benchmark real é **500 caracteres e overlap desejado de 100 caracteres**.

A saída contém `ChunkDraft[]`, com conteúdo, ordem e `ChunkSpan` de cada página de origem. Os offsets são **UTF-16**, início inclusivo e fim exclusivo, tal como `String.slice`. O conteúdo do chunk deve ser reconstruível pela concatenação de seus spans.

O algoritmo tenta respeitar parágrafos, quebras de linha, frases e espaços, usando cortes menores como fallback. `chunkSize` é um máximo; `chunkOverlap` não é obrigatoriamente exato em todos os casos. Chunks podem atravessar páginas.

## Execução e persistência

- `ChunkingController` disponibiliza a criação e consulta de processamentos.
- `ChunkingQueueService` enfileira `process-chunks` no BullMQ/Redis.
- `ChunkingProcessor` delega ao `ChunkingService`, que persiste `ProcessingRun`, `Chunk` e `ChunkSpan`.
- `ChunkingService.execute` usa transação e lock de linha PostgreSQL para evitar gravações duplicadas em tentativas concorrentes ou reentregues. Processamentos `READY` são idempotentes.
- O processamento registra nome, versão e parâmetros da estratégia; reprocessamentos explícitos criam versões distintas e **não substituem automaticamente a versão publicada**.
- A indexação dos embeddings e a publicação são etapas posteriores e com opt-in próprio.

Arquivos principais: `src/chunking/recursive-character-chunking.strategy.ts`, `src/chunking/chunking.service.ts` e `src/worker.module.ts`.

## Limitações

- A V0 usa caracteres, **não tokens**. Suporte a unidade `TOKEN` exigirá tokenizer e regras específicas.
- O splitter não reconhece cabeçalhos, artigos ou tabelas como elementos estruturais.
- A extração PDF pode perder espaços e a ordem visual. Na junção de páginas sem separadores existentes, o texto pode ficar colado.
- A operação grava chunks dentro de transação; documentos grandes podem exigir otimização de lotes e tempo de execução.
- BullMQ pode reentregar trabalhos interrompidos, mas não garante reconciliação de todo job perdido entre PostgreSQL e Redis.

## Verificação

```powershell
npm run lint
npm run build
npm run test:unit
npm run test:integration
npm run test:e2e
```

A CI executa integração e E2E com PostgreSQL e Redis separados. Para a avaliação quantitativa, [evaluation/README-real-benchmark.md](../../evaluation/README-real-benchmark.md) documenta o corpus congelado. Novas estratégias de chunking ficam fora do escopo obrigatório da V0.
