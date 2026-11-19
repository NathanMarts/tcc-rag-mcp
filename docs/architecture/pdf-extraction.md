# Extração assíncrona — primeira implementação V0

**Status:** código publicado, ainda não compilado/executado no ambiente local. Validar antes de considerar concluído.

## Objetivo e decisão

- O upload de PDF continua independente da extração.
- `POST /documents/:documentId/extractions` cria `ExtractionRun` em `QUEUED` e enfileira `extract-document` no BullMQ com `jobId = extractionRunId`.
- O processo `npm run start:worker` usa `pdfjs-dist` (modo legacy, Node) para extrair cada página e salvar `Page(number, content, contentHash)`.
- O worker coloca a extração em `PROCESSING`, grava páginas e muda para `READY` na mesma transação PostgreSQL. Em erro registra `FAILED` e deixa a fila tentar novamente (3 tentativas).
- Repetir o mesmo job usa a mesma `ExtractionRun`, substitui eventuais páginas da mesma execução em transação e não duplica registros. Novas requisições POST criam deliberadamente novas versões da extração.
- O endpoint GET retorna a versão e as páginas, ordenadas por número.
- A fila antiga `verify-document` continua atendida pelo mesmo worker para preservar os testes anteriores.

## Teste no Windows PowerShell

Antes de atualizar, fazer commit das alterações locais em package.json/package-lock.json:

```powershell
git status
# Se houver alterações locais, preserve-as com commit antes do pull.
git pull origin main
npm install
npm run build
```

Em dois terminais diferentes:

```powershell
npm run start
# outro terminal
npm run start:worker
```

Em terceiro terminal:

```powershell
curl.exe -X POST http://127.0.0.1:3000/documents/c14c8b41-ce2d-4462-a1ec-1432df6f9472/extractions
```

Copiar `extractionRunId` da resposta e usar:

```powershell
curl.exe http://127.0.0.1:3000/documents/c14c8b41-ce2d-4462-a1ec-1432df6f9472/extractions/SEU_EXTRACTION_RUN_ID
```

Esperado: `status: READY` com 3 `pages` para o PDF fictício já cadastrado. Se falhar, inspecionar o log do worker e `errorMessage` na extração.

## Limitações e pontos de robustez

- PDF.js extrai apenas a camada de texto: PDFs exclusivamente escaneados precisarão de OCR em outra etapa.
- A reconstrução da ordem de leitura e dos espaços é heurística inicial. A fidelidade/normalização precisa ser avaliada antes de criar ChunkSpan offsets. Cada versão de texto extraído deverá permanecer imutável quando usada por um ProcessingRun.
- A extração limita-se a PDFs de 1 a 500 páginas; o upload atual tem limite de 15 MiB. Não expor estes endpoints sem autenticação.
- O filesystem precisa ser compartilhado com o worker. Hoje API/worker rodam no mesmo host, lendo `DOCUMENT_STORAGE_PATH`.
- Falha entre gravar a `ExtractionRun` no PostgreSQL e enfileirar no Redis pode deixar execução FAILED; publicação exatamente-uma-vez entre bancos não é garantida. Implementar recuperação/outbox ou rotina de reconciliação ao evoluir.
- Se o worker morrer abruptamente após marcar PROCESSING, o job deve ser retomado pelo mecanismo de recuperação do BullMQ; precisa de teste de integração específico.
- Não existe processamento automático ao subir um PDF nem geração de chunks/embeddings nesta entrega.
- Os arquivos Prisma e migrations permanecem inalterados; `ExtractionRun` e `Page` já existiam no esquema.
- Biblioteca selecionada: `pdfjs-dist@^6.5.438`; confirmar a versão exata no `package-lock.json` atualizado em ambiente local.
