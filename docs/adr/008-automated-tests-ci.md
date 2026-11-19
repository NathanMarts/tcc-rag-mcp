# ADR-008 — Estratégia de testes automatizados e CI

- Status: Accepted
- Data: 19/11/2026

## Contexto

A V0 possui NestJS 12, Prisma 7, PostgreSQL/pgvector, Redis, BullMQ e processamento assíncrono de PDFs. Uma compilação bem-sucedida não prova persistência, idempotência, comportamento das filas ou integridade dos dados. O TCC também necessita de resultados reproduzíveis.

## Decisão

1. Usar **Vitest** como executor dos testes unitários, de integração e E2E, com **Supertest** para HTTP e **V8 coverage**.
2. Testes unitários não dependem de infraestrutura; testes de integração usam PostgreSQL/pgvector real e dados de teste isolados; testes E2E atravessam API, BullMQ, worker e banco reais.
3. CI no **GitHub Actions**, executada em push e pull requests, com jobs de qualidade e de integração, containers temporários de PostgreSQL + pgvector e Redis.
4. Exigir build, lint, testes e verificação de dependências, com `npm ci` para instalação reproduzível. O bloqueio de merges exige configurar as regras de proteção da branch no GitHub.
5. Fixture de PDF gerada por código. Não usar serviços externos pagos, chaves OpenAI ou banco de produção nos testes automáticos.
6. Manter regressões do RAG (dataset rotulado, métricas e experimentos) em suíte separada, posterior, distinta dos testes funcionais.

## Consequências

- Os testes que usam banco e Redis devem ter configurações isoladas, limpeza e timeouts definidos.
- Dependências de teste ficam em `devDependencies`, com `package-lock.json` sincronizado.
- Cobertura V8 será medida; metas quantitativas passam a valer depois de uma linha de base confiável. Não equiparar 100% de linhas com correção.
- Testes não demonstram equivalência ao ambiente de produção nem substituem revisão de arquitetura e segurança.
- O pipeline inicial pode revelar defeitos reais da extração, do processamento ou da configuração: corrigir em vez de enfraquecer as verificações.

## Implantação por etapas

- Etapa 1: configuração de runner, lint, cobertura, primeiras unidades e CI.
- Etapa 2: integração com PostgreSQL e constraints; E2E upload → fila → extração.
- Etapa 3: expandir cenários de retries, idempotência, ativação transacional/rollback e regressões de recuperação.

As etapas 1 e 2 recebem arquivos iniciais nesta mudança; **não são consideradas aprovadas pela execução até o pipeline ficar verde**.
