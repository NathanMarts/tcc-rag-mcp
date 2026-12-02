# Upload e registro de PDFs — V0

O serviço `DocumentsService` registra PDFs institucionais e guarda o arquivo original em filesystem local.

## Rotas

- `POST /documents`: envia campo multipart `file`, com limite de 15 MiB e validação preliminar da assinatura `%PDF-`.
- `GET /documents`: lista metadados e referência à versão ativa, sem retornar bytes do PDF nem `BigInt` cru.
- `POST /documents/:documentId/auto-process`: inicia extração automática para PDF já cadastrado quando as flags de processamento permitirem.

Os arquivos ficam em `DOCUMENT_STORAGE_PATH/documents/<uuid>.pdf`. A linha `Document` registra nome original, título, SHA-256, tamanho e chave lógica `storageKey`. Se persistir no banco falhar após salvar o arquivo, o serviço tenta remover o arquivo criado.

Por padrão, o upload **não** faz chamadas pagas. Com `AUTO_PIPELINE_ON_UPLOAD=true` e `EMBEDDING_JOBS_ENABLED=true`, o upload também inicia a extração → chunking → embeddings de modo assíncrono; publicação permanece separada. Veja [automatic-ingestion.md](automatic-ingestion.md).

## Teste manual

Com API e Docker iniciados:

```powershell
curl.exe -X POST http://127.0.0.1:3000/documents -F "file=@C:\caminho\para\arquivo.pdf"
curl.exe http://127.0.0.1:3000/documents
```

Confirme o registro no banco e o PDF em `storage/documents/`. Os E2E de upload e processamento usam um banco separado.

## Limitações

A assinatura `%PDF-` **não** substitui parser robusto nem antivírus. O upload bufferiza no máximo 15 MiB em memória; streaming é evolução para PDFs maiores. Não há deduplicação automática por SHA-256, download nem exclusão de arquivos no fluxo V0. O banco e o filesystem não formam uma transação única; ambos devem ser preservados no backup.

A API é local, sem autenticação/CSRF/limite de custos por usuário. **Não expor em rede pública.**
