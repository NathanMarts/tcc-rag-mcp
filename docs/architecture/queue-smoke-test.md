# BullMQ — teste de integração inicial

**Status:** código publicado; teste local de build e execução ainda pendente.

## Objetivo

Testar o caminho HTTP → BullMQ → Redis → worker NestJS → consulta PostgreSQL, **sem iniciar extração real** nesta etapa.

A API registra `verify-document` na fila `document-extraction`. Um processo separado (`src/worker.ts`) consome o job e confirma que o documento existe no PostgreSQL. Essa verificação não cria `ExtractionRun`, não lê o PDF e não altera o status do documento.

## Executar localmente

1. Fazer `git status` antes do pull e preservar alterações não commitadas.
2. `git pull origin main`.
3. `npm install` para sincronizar `package-lock.json` e instalar as dependências declaradas.
4. `npm run build` (gera Prisma Client e compila API e worker).
5. Confirmar que Redis e PostgreSQL estão ativos (`docker compose ps`).
6. Abrir **dois terminais** no projeto, deixando os processos em execução:

```powershell
# Terminal A
npm run start

# Terminal B
npm run start:worker
```

7. Em um terceiro terminal, enfileirar usando um ID de documento **existente**:

```powershell
curl.exe -X POST http://127.0.0.1:3000/queue-test/documents/c14c8b41-ce2d-4462-a1ec-1432df6f9472
```

Resposta esperada: JSON contendo `jobId` e `queue`. Depois consultar o `jobId` retornado:

```powershell
curl.exe http://127.0.0.1:3000/queue-test/jobs/SEU_JOB_ID
```

O estado esperado é `completed`, com `result.verified: true`. O console do worker deve registrar o documento encontrado.

## Observações

- Os endpoints `/queue-test` são **apenas de desenvolvimento e sem autenticação**. Remover, proteger ou substituir antes de expor o sistema publicamente.
- O job usa 3 tentativas, backoff exponencial e retenção limitada. Um job já removido pode retornar 404 ao consultar o status.
- O upload PDF permanece independente da fila nesta fase; é possível testar sem fazer novo upload.
- A etapa seguinte implementará extração real e persistência de `ExtractionRun` e `Page`, com idempotência e estados. A publicação confiável de jobs após commits do PostgreSQL exige tratar falhas entre banco e Redis.
- O `package-lock.json` local deve ser atualizado com `npm install` e commitado pelo usuário; foi alterado apenas `package.json` no GitHub.
