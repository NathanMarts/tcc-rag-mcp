# Infraestrutura local — V0

**Status:** Compose criado, ainda não testado neste repositório com Docker e Prisma.

## Serviços

- PostgreSQL 17 + pgvector 0.8.7: imagem `pgvector/pgvector:0.8.7-pg17-trixie`.
- Redis 7.4.12 (Alpine): fila BullMQ e retries.
- Persistência em volumes Docker `postgres_data` e `redis_data`.
- Portas expostas somente em `127.0.0.1`; **não usar como configuração de produção**.

## Iniciar

```bash
cp .env.example .env
# Edite POSTGRES_PASSWORD e DATABASE_URL no .env com o mesmo valor.
docker compose config
docker compose up -d
docker compose ps
```

## Verificações

```bash
docker compose exec postgres psql -U tcc -d tcc_rag_mcp -c "SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';"
docker compose exec redis redis-cli ping
```

Esperado: extensão `vector` na primeira consulta e `PONG` na segunda.

## Próxima etapa: Prisma

O `prisma/schema.prisma` é ainda um rascunho e não foi validado. Fixar dependências e versão, executar `prisma validate`, gerar migration inicial e validar constraints transversais das versões e offsets. A extensão `vector` é criada na inicialização de um banco vazio, mas a primeira migration deve lidar com bancos onde o bootstrap não ocorreu.

**Cuidados:** os scripts em `docker/postgres/init` rodam somente quando o volume PostgreSQL é criado pela primeira vez. `docker compose down -v` apaga os dados locais. Se a senha contiver caracteres especiais, codifique-a corretamente na URL do Prisma. No host use `localhost`; entre containers use os nomes dos serviços (`postgres`, `redis`).

## Referências

- https://hub.docker.com/r/pgvector/pgvector/tags
- https://hub.docker.com/_/redis
- https://docs.docker.com/compose/
