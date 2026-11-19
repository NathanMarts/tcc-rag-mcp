# Testes automatizados e CI

**ADR:** [ADR-008](adr/008-automated-tests-ci.md) — decisão aprovada em 19/11/2026.

**Status:** suite, workflow e scripts foram publicados no GitHub, mas não executados/validados neste ambiente. A confirmação depende de rodar os comandos e de uma execução verde no GitHub Actions.

## Ferramentas

- Vitest + V8 coverage: unidades, integração e E2E
- Supertest: API HTTP NestJS
- pdf-lib (somente em teste): cria PDF válido de duas páginas, sem baixar arquivos externos
- ESLint + typescript-eslint: análise estática
- GitHub Actions: lint, build, unitários, cobertura, PostgreSQL/pgvector + Redis, integração e E2E

## Como preparar localmente

1. Confirmar `git status` e preservar alterações locais antes de `git pull origin main`.
2. Executar `npm install` (sincroniza o `package-lock.json` com novas `devDependencies`). **Fazer commit de package.json e package-lock.json juntos**, pois o CI usa `npm ci` e falhará se divergirem.
3. Executar `npm run lint`, `npm run build`, `npm run test:unit`, `npm run test:coverage`.

### Integração/E2E: banco separado

**Não usar a URL de desenvolvimento para os testes.** Levantar os serviços dedicados:

```powershell
docker compose -f compose.test.yaml up -d
$env:DATABASE_URL = "postgresql://tcc_test:tcc_test_password@localhost:55433/tcc_test?schema=public"
$env:REDIS_HOST = "127.0.0.1"
$env:REDIS_PORT = "56379"
npx prisma migrate deploy
npm run build
npm run test:integration
npm run test:e2e
```

Ao terminar:

```powershell
docker compose -f compose.test.yaml down -v
Remove-Item Env:DATABASE_URL
Remove-Item Env:REDIS_HOST
Remove-Item Env:REDIS_PORT
```

**Atenção:** usar apenas `down -v` com `compose.test.yaml`. Nunca executar `docker compose down -v` no projeto de desenvolvimento se você quiser preservar seus documentos e dados locais.

## GitHub Actions

Workflow: [ci.yml](../.github/workflows/ci.yml). Disparado em push da branch principal e PRs.

- Job `quality`: `npm ci`, lint, build, unitários, cobertura, `npm audit --audit-level=high`.
- Job `integration`: containers isolados, `prisma migrate deploy`, build, integração e E2E.

O GitHub Actions executa os testes e registra os logs. **Proteger a branch e exigir checks** é uma configuração independente que precisa ser habilitada no repositório.

## Políticas

- Sem chamadas pagas à OpenAI durante os testes automáticos.
- Testes de integração e E2E não devem apontar para produção nem para o banco local de desenvolvimento.
- Resultados de testes podem identificar bugs na extração; não enfraquecer as asserções apenas para deixar CI verde.
- A meta de cobertura será definida depois de uma linha de base real, com foco no código de regras de negócio.
- Testes de qualidade de RAG sobre corpus rotulado serão adicionados em fase posterior, separados dos testes funcionais.
- Falta expandir teste de corrida com múltiplos workers, retries e rollback de ativação.
