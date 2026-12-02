# Infraestrutura local — V0

**Estado:** PostgreSQL/pgvector, Redis, migrations Prisma, testes de integração e E2E executados em CI.

## Serviços

- PostgreSQL 17 + pgvector 0.8.7: `pgvector/pgvector:0.8.7-pg17-trixie`.
- Redis 7.4: filas, tentativas e reentregas do BullMQ.
- Volumes Docker para banco/Redis; arquivos de PDFs originais permanecem em `DOCUMENT_STORAGE_PATH` no host por padrão.
- Portas em loopback para desenvolvimento. **Não usar esta composição como implantação pública.**

## Instalação e execução

```powershell
Copy-Item .env.example .env
# Ajuste as senhas no .env (POSTGRES_PASSWORD e DATABASE_URL).
npm ci
npm ci --prefix apps/backoffice
docker compose up -d
npx prisma migrate deploy
npm run build
npm run backoffice:build
```

A API, o worker e o MCP são executados em processos distintos, a partir da raiz do repositório:

```powershell
npm run start
npm run start:worker
npm run start:mcp
```

O MCP geralmente é inicializado pelo cliente/agente via `.mcp.json`, não é necessário abrir manualmente um terceiro processo durante a demonstração.

## Verificação

```powershell
docker compose ps
npx prisma validate
npm run test:unit
```

Use banco de dados **separado** para `test:integration` e `test:e2e` (consulte [docs/testing.md](../testing.md) e `compose.test.yaml`). Nunca rode suítes que alteram dados contra o corpus real.

A extensão pgvector é aplicada por init/migration; scripts sob `docker/postgres/init` só rodam na primeira criação do volume. **`docker compose down -v` apaga os dados locais.** Não execute esse comando em ambiente com corpus que precise ser preservado.

A API e o worker precisam acessar o mesmo `DOCUMENT_STORAGE_PATH`. Configure `AUTO_PIPELINE_ON_UPLOAD`, `EMBEDDING_JOBS_ENABLED` e `AUTO_PUBLISH_DOCUMENTS` conscientemente: geração de embeddings reais consome a API OpenAI.
