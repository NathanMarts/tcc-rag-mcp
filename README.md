# TCC — Recuperação Documental com RAG e MCP

Projeto de TCC de Ciência da Computação: prova de conceito de ingestão e recuperação semântica de informações em PDFs públicos institucionais da UFRRJ, com integração a agentes por **Model Context Protocol (MCP)**.

**Estado:** implementação funcional da V0; ingestão, extração, chunking, embeddings, busca semântica e ferramentas MCP testados localmente. Integração com agente externo em validação.  
**Meta da V0:** 31/12/2026.

## Recorte do TCC e evolução planejada

O foco principal é **desenvolver e validar um sistema de recuperação documental RAG integrado a agentes via MCP**, e não executar um estudo comparativo exaustivo de algoritmos.

- **Implementação V0:** Recursive Character Chunking (500 caracteres, overlap 100), embeddings OpenAI `text-embedding-3-small` e ranking semântico por pgvector/cosseno.
- **Flexibilidade arquitetural:** as estratégias de chunking e de ranking são acessadas por contratos substituíveis. Atualmente há uma implementação de cada; o processamento, o corpus publicado e a verificação de fontes continuam integrados ao backend.
- **Validação:** ingestão de PDFs reais, busca e leitura por MCP, citações por página, cenários de ambiguidade/ausência de evidência e benchmark exploratório existente (26 perguntas). Esse benchmark não obriga implementar novos algoritmos.
- **Fora do escopo obrigatório:** BM25, RRF, chunking structure-aware, comparações de modelos de embeddings e coleta automática do portal. São possibilidades futuras, não entregas prometidas para a V0.
- **Histórico operacional:** `ExtractionRun` e `ProcessingRun` são mantidos para acompanhar estados, falhas e reprocessamentos e para preservar a versão publicada. Não pretendemos construir uma plataforma de experimentos completa.

## Escopo da V0
- Upload de PDF e armazenamento em filesystem persistente, usando chaves lógicas no banco; adaptador genérico `DocumentStorage` ainda é evolução possível.
- Fila BullMQ/Redis e worker para extração de texto por páginas e chunking rastreável.
- Embeddings com `text-embedding-3-small`, via interface `EmbeddingProvider`.
- PostgreSQL + pgvector, recuperação semântica e referências ao documento/página.
- MCP Server com descoberta de documentos ativos, pesquisa global e leitura de páginas; demonstração com fontes.

## Publicação de versões documentais
- [TCC-32 — Publicar uma versão ativa indexada por documento](docs/architecture/active-processing-run.md). A ativação é explícita (não ocorre automaticamente após o processamento) e está protegida por opção local.
- [Busca global no acervo ativo, sem IDs no MCP (TCC-33/34)](docs/architecture/corpus-search.md); a busca REST por versão permanece disponível para experimentos.
- [Descoberta de documentos ativos e desambiguação no agente](docs/architecture/mcp-tools.md). O Copilot recebe orientações em `.github/copilot-instructions.md`; a aderência precisa ser testada.

## Arquitetura e planejamento
- [Visão geral](docs/architecture/overview.md)
- [Backlog da V0](docs/backlog.md)
- [Índice de ADRs](docs/adr/README.md)
- [Notas de pesquisa](docs/research/notes.md)

## Decisões arquiteturais
| ADR | Decisão |
| --- | --- |
| [001](docs/adr/001-modular-monolith.md) | Monólito modular NestJS |
| [002](docs/adr/002-document-storage.md) | Filesystem local com chave lógica; abstração de storage futura |
| [003](docs/adr/003-cross-page-chunks.md) | Chunks multipágina rastreáveis |
| [004](docs/adr/004-async-document-processing.md) | Processamento assíncrono BullMQ + Redis |
| [005](docs/adr/005-semantic-retrieval.md) | Busca semântica na V0 |
| [006](docs/adr/006-embedding-provider.md) | OpenAI text-embedding-3-small com abstração |
| [007](docs/adr/007-recursive-chunking.md) | Chunking recursivo e rastreabilidade |
| [008](docs/adr/008-automated-tests-ci.md) | Testes automatizados e CI |

## Evoluções após a V0
Coletor automático do portal da UFRRJ, busca lexical/híbrida, comparações experimentais e aprofundamento da escrita acadêmica.

## Backoffice local (gestão de PDFs)

Nova interface para fazer upload, acompanhar extração, chunking e embeddings em tempo real e publicar/despublicar versões com opt-in local (sem autenticação multiusuário). Veja [configuração e limitações de segurança](docs/backoffice.md).

Frontend React 19 + Vite + Tailwind CSS 4 + componentes no padrão shadcn/ui em `apps/backoffice/`. Execute `npm run backoffice:install` (instalação reprodutível com lockfile) e `npm run backoffice:build` para gerar os assets, ou `npm run backoffice:dev` para hot reload em **http://127.0.0.1:5173/backoffice/**. Com `BACKOFFICE_ENABLED=true` e API reiniciada, a versão compilada abre em **http://127.0.0.1:3000/backoffice**. A interface é local, sem autenticação; **não exponha o serviço na rede**. Upload automático com embeddings pagos continua exigindo `AUTO_PIPELINE_ON_UPLOAD=true` e `EMBEDDING_JOBS_ENABLED=true`; publicação separada continua controlada por `DOCUMENT_ACTIVATION_ENABLED` / `AUTO_PUBLISH_DOCUMENTS`.

## Processamento automático após upload
- [Fluxo automático upload → extração → chunks → embeddings → publicação](docs/architecture/automatic-ingestion.md).
- Ativado somente com `AUTO_PIPELINE_ON_UPLOAD=true` e `EMBEDDING_JOBS_ENABLED=true`; para publicar automaticamente no acervo, configure também `AUTO_PUBLISH_DOCUMENTS=true` (laboratório local). Sem isso, o upload mantém o fluxo manual anterior.
- Para PDFs já enviados, existe `POST /documents/:documentId/auto-process`, sem necessidade de novo upload.

## Corpus real para validação (TCC-17)

- [Cinco PDFs públicos oficiais da UFRRJ e procedimento de descarga](evaluation/README-real-corpus.md).
- `npm run corpus:download` baixa e valida os PDFs em `storage/corpus-real/` (ignorado no Git), registra URLs de origem e SHA-256 e **não executa o pipeline de embeddings**.
- As fontes são catalogadas em [`evaluation/corpus-ufrrj-manifest.json`](evaluation/corpus-ufrrj-manifest.json). Não confundir esse conjunto com o benchmark sintético de 12 perguntas.

## Avaliação quantitativa (Recall@5 e MRR@5)

- [Benchmark exploratório com 5 PDFs reais, 26 perguntas e 29 evidências](evaluation/baseline-real-v0-2026-11-23.md); resultados não implicam superioridade de uma estratégia sobre outras.

- [Metodologia e conjunto de 12 perguntas do laboratório](evaluation/README.md).
- Execute `npm run eval:preflight` após `npm run build` para conferir gratuitamente os documentos ativos e as evidências de referência no banco local.
- Depois de corrigir eventuais inconsistências do gabarito, `npm run eval:run` faz consultas reais com custo na API OpenAI e salva o relatório em `.test-results/retrieval-benchmark.json`. Os resultados do benchmark sintético e da comparação pareada entre K=5 e K=10 estão registrados em [evaluation/baseline-v0-2026-11-22.md](evaluation/baseline-v0-2026-11-22.md).

## Como executar
1. Configure o arquivo `.env` a partir de `.env.example` (não faça commit de credenciais).
2. Inicie PostgreSQL/pgvector e Redis: `docker compose up -d`.
3. Instale dependências e compile: `npm ci` e `npm run build`.
4. API HTTP: `npm run start`. Worker: `npm run start:worker` (terminal separado).
5. MCP local: `npm run start:mcp` com `MCP_TOOLS_ENABLED=true`; habilite `MCP_SEARCH_ENABLED=true` apenas para testes de busca com custo de API. `list_active_documents` descobre PDFs ativos sem cobrança; `search_documents` recebe apenas `query` e `limit?` e pesquisa as versões publicadas; `get_page` lê a fonte.
6. [Demonstração com agente Copilot no VS Code](docs/mcp-agent-demo.md) usando a configuração portável [`.mcp.json`](.mcp.json) na raiz do projeto.

A busca semântica exige `OPENAI_API_KEY` no `.env` e uma `ProcessingRun` completamente indexada.

## Autor
Nathan Martins
