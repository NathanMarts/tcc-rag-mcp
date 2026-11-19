# Chunking com rastreabilidade — incremento inicial de TCC-07

**Status:** algoritmo validado localmente (11 testes unitários aprovados); persistência e testes de integração publicados, ainda pendentes de execução/validação.

## Contrato

Arquivo: `src/chunking/recursive-character-chunking.strategy.ts`.

- Entrada: páginas da mesma `ExtractionRun`, cada uma com `id`, `number` e `content`.
- Configuração inicial: `{ unit: "CHARACTER", chunkSize, chunkOverlap }`.
- Saída: `ChunkDraft[]`, contendo `chunkIndex`, `content` e `spans[]`. Cada span informa `pageId`, `pageNumber`, `pageStartOffset`, `pageEndOffset`, `chunkStartOffset` e `chunkEndOffset`.
- Offsets são **UTF-16** (mesmo padrão de `String.slice` no JavaScript), inclusivos no início e exclusivos no fim.
- O conteúdo das páginas não é normalizado, aparado nem modificado nesta etapa; o algoritmo **não insere separadores sintéticos** ao concatenar páginas. O conteúdo de cada chunk deve ser reconstruível apenas pelos spans.
- Preferência de divisão por parágrafo, linha, pontuação e espaço, com fallback para corte por tamanho máximo. O tamanho é um limite máximo, não uma promessa de comprimento uniforme.
- Validar que `chunkSize >= 2` e `0 <= chunkOverlap < chunkSize`; o overlap solicitado é **máximo desejado**, não necessariamente exato quando a preferência por separadores cria um fragmento curto.
- Evitar dividir pares substitutos UTF-16 no meio de emojis. Testes de Unicode e de fronteiras entre páginas são essenciais.

## Por que esta versão não é TOKEN

A ADR-007 aprovou unidades declaradas como tokens ou caracteres, mas não fixou tokenizer, tamanho ou overlap. A implementação inicial adota caracteres para permitir rastreabilidade de offsets exatos sem dependência de tokenizer. O suporte a TOKEN deverá entrar com contrato/tokenizer próprio e testes específicos; **não interpretar `chunkSize` como tokens nesta versão**.

## Limitações

- Concatenar o texto sem acrescentar delimitador pode unir o último caractere de uma página ao primeiro da próxima quando os textos não contêm espaços. É uma escolha provisória para não criar caracteres sem origem. Uma etapa posterior poderá introduzir separadores sintéticos com rastreabilidade explícita ou normalização com mapa de origem.
- Não detecta estrutura semântica nem garante que sentenças não sejam divididas.
- A estratégia permanece **pura e sem banco**. O novo `ChunkingService` recebe uma `ExtractionRun READY`, cria uma nova `ProcessingRun` e persiste `Chunk` e `ChunkSpan` em transação. Em erro, mantém a versão com status `FAILED`. Ainda falta orquestração por fila, testes de concorrência e imutabilidade histórica reforçada.
- Testes unitários validaram o algoritmo (5/5 localmente). Novo teste de integração para persistência, versões independentes e rastreabilidade publicado, aguardando execução. Ainda falta E2E HTTP/worker para chunking.
- Ainda não definimos os parâmetros finais para a V0. Eles deverão ser registrados com `strategyVersion` no processamento.

## Validar

```powershell
npm run lint
npm run build
npm run test:unit
```

Após validação, a próxima entrega é persistência e orquestração assíncrona do processamento.

## Segundo incremento — persistência transacional

Arquivo: `src/chunking/chunking.service.ts`.

- Método `process(extractionRunId, { chunkSize, chunkOverlap, unit: "CHARACTER" })` só aceita extrações READY, e uma nova chamada cria outra ProcessingRun.
- Registra nome/versão da estratégia e parâmetros na ProcessingRun.
- Insere Chunk e ChunkSpan numa única transação e muda status para READY somente após todos os inserts.
- Falha durante inserts reverte os chunks inseridos e registra a ProcessingRun como FAILED.
- Método `get(processingRunId)` retorna chunks ordenados e os spans incluindo a página de origem.
- **Ainda não há endpoint HTTP nem consumo BullMQ para chunking**: esta fase valida primeiro persistência e contrato de domínio.
- O processamento é síncrono e faz um insert por chunk; deve migrar para worker/batches para PDFs grandes. A transação possui timeout explícito de 120 segundos.
- Para textos extraídos vazios, o serviço rejeita o processamento. Um PDF escaneado sem camada de texto dependerá de OCR em outra fase.

Validar com banco de testes dedicado e migrations aplicadas:

```powershell
npm run lint
npm run build
npm run test:unit
npm run test:integration
```
