# Backoffice local — gestão de documentos (V0)

O painel é uma aplicação **React 19 + Vite + Tailwind CSS 4** em `apps/backoffice/`, servida pela API NestJS em `/backoffice`. É uma ferramenta **local e sem autenticação**: a API escuta em `127.0.0.1` e não deve ser exposta em rede.

## Preparação e execução

Na raiz do repositório:

```powershell
npm ci
npm ci --prefix apps/backoffice
npm run backoffice:build
npm run build
docker compose up -d
```

Configure `.env` a partir de `.env.example`. Para abrir o painel sem iniciar automaticamente processamento pago:

```dotenv
BACKOFFICE_ENABLED=true
AUTO_PIPELINE_ON_UPLOAD=false
EMBEDDING_JOBS_ENABLED=false
AUTO_PUBLISH_DOCUMENTS=false
DOCUMENT_ACTIVATION_ENABLED=false
```

Inicie a API e, quando precisar processar PDFs, o worker em outro terminal:

```powershell
npm run start
npm run start:worker
```

Acesse **http://127.0.0.1:3000/backoffice**. O backend serve `apps/backoffice/dist/index.html` e seus assets. **Não existe fallback HTML antigo**: quando a interface não estiver compilada, a rota informa como executar `npm run backoffice:build`.

Para desenvolver com hot reload, use `npm run backoffice:dev` e abra **http://127.0.0.1:5173/backoffice/**. O Vite encaminha as rotas `/documents` e `/backoffice/api` à API local.

## O que o painel permite

- Upload de PDFs de até 15 MiB, com confirmação antes de iniciar processamento que pode gerar custos.
- Visão geral dos documentos, estados de extração, chunking e embeddings, indexação, publicação e falhas.
- Filtros, busca textual, atualização periódica e progresso factual (`embeddingsStored / embeddingsExpected`).
- Inspeção das páginas extraídas, chunks e referências de origem, com paginação de dez itens; os vetores não são expostos.
- Consulta a histórico limitado de versões e indicação da versão ativa.
- Publicação/despublicação mediante habilitação explícita `DOCUMENT_ACTIVATION_ENABLED=true`, com validação transacional.

Os endpoints de inspeção permanecem **somente leitura**:

```text
GET /backoffice/api/overview
GET /backoffice/api/documents/:documentId
GET /backoffice/api/documents/:documentId/pages?extractionRunId=UUID&page=1
GET /backoffice/api/documents/:documentId/chunks?processingRunId=UUID&page=1
```

O painel usa o ícone `apps/backoffice/public/assets/pdf-document.png` e o componente `PipelineTimeline` para representar **Extração → Chunking → Embeddings**. Não atribui percentuais inventados aos estágios sem progresso mensurável.

## Flags e custos

- `BACKOFFICE_ENABLED=true`: habilita painel e APIs locais de inspeção.
- `AUTO_PIPELINE_ON_UPLOAD=true` **e** `EMBEDDING_JOBS_ENABLED=true`: habilitam processamento após upload e chamadas pagas à API OpenAI.
- `DOCUMENT_ACTIVATION_ENABLED=true`: permite publicar e despublicar versões.
- `AUTO_PUBLISH_DOCUMENTS=true`: publica automaticamente versões indexadas quando o fluxo automático terminar; **deixar desabilitada** se os documentos precisam ser revisados.

`AUTO_PUBLISH_DOCUMENTS=false` **não impede custos de embeddings** quando o pipeline pago estiver ativo. Reinicie API/worker após mudar configurações relevantes.

## Limitações

A V0 não tem autenticação, autorização por usuário, proteção CSRF, rate limiting, orçamento por usuário ou auditoria de ações. **Nunca exponha o serviço publicamente.**

Os cards resumem a última extração/processamento, que pode diferir da versão publicada. O painel não avalia Recall/MRR nem substitui a inspeção visual de PDFs, especialmente tabelas e páginas sem camada de texto. Para avaliação acadêmica, consulte [evaluation/README.md](../evaluation/README.md).

A API depende do diretório de execução: **inicie o NestJS a partir da raiz do repositório**. Para reproduzir instalações use `npm ci` com os dois lockfiles versionados, sem atualizar versões implicitamente.
