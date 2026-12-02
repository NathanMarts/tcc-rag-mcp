# Extração de PDFs — V0

O upload e a extração são responsabilidades diferentes. O PDF original é salvo localmente em `DOCUMENT_STORAGE_PATH` (padrão `./storage`), enquanto páginas e metadados ficam no PostgreSQL.

## Fluxo implementado

1. `POST /documents` registra o PDF original com SHA-256 e caminho lógico (`storageKey`).
2. `POST /documents/:documentId/extractions` cria uma `ExtractionRun` e enfileira o job BullMQ `extract-document`. Quando configurado, o fluxo automático inicia após o upload.
3. O processo `npm run start:worker`, via `ExtractionProcessor`, usa `PdfTextExtractor` e `pdfjs-dist` para recuperar a camada textual página por página.
4. O worker grava as `Page` e marca a execução `READY` em transação; em falha registra `FAILED` e permite retry. O pipeline automático segue para chunking e embeddings, se habilitado.
5. `GET /documents/:documentId/extractions/:extractionRunId` permite consultar status e páginas.

Reexecutar o mesmo job atualiza páginas da **mesma extração** em transação; uma extração manual nova cria outra `ExtractionRun`. O worker não atende mais o antigo job de smoke test `verify-document`.

## Restrições e riscos

- Apenas a camada textual é extraída. PDF escaneado pode produzir páginas vazias; **OCR não integra a V0**.
- A ordem de leitura do PDF é aproximada; tabelas e formatação devem ser verificadas antes de confiar em evidências.
- Limites V0: upload até 15 MiB e extração entre 1 e 500 páginas.
- API e worker precisam acessar o mesmo filesystem; a V0 é local, não distribuída.
- O vínculo entre um commit PostgreSQL e o enqueue Redis não é uma transação distribuída. Falhas entre essas operações podem exigir reconciliação manual.
- Reprocessamentos históricos devem preservar a relação entre páginas, chunks e a versão ativa. Não exponha rotas sem autorização em rede pública.

## Testar

Use um **banco de testes** e execute `npm run test:integration` e `npm run test:e2e`. Há cobertura do pipeline real em `test/e2e/extraction.e2e.spec.ts` e `test/e2e/auto-pipeline.e2e.spec.ts` sem chamadas pagas à OpenAI.

O processamento automático e as flags de custo estão descritos em [automatic-ingestion.md](automatic-ingestion.md).
