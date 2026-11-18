# TCC — Recuperação Documental com RAG e MCP

Projeto de TCC de Ciência da Computação: prova de conceito de ingestão e recuperação semântica de informações em PDFs públicos institucionais da UFRRJ, com integração a agentes por **Model Context Protocol (MCP)**.

**Estado:** arquitetura inicial documentada; implementação ainda não iniciada.  
**Meta da V0:** 31/12/2026.

## Escopo da V0
- Upload de PDF, armazenamento em filesystem persistente com `DocumentStorage`.
- Fila BullMQ/Redis e worker para extração de texto por páginas e chunking rastreável.
- Embeddings com `text-embedding-3-small`, via interface `EmbeddingProvider`.
- PostgreSQL + pgvector, recuperação semântica e referências ao documento/página.
- MCP Server com ferramentas de pesquisa e leitura; demonstração com fontes.

## Arquitetura e planejamento
- [Visão geral](docs/architecture/overview.md)
- [Backlog da V0](docs/backlog.md)
- [Índice de ADRs](docs/adr/README.md)
- [Notas de pesquisa](docs/research/notes.md)

## Decisões arquiteturais
| ADR | Decisão |
| --- | --- |
| [001](docs/adr/001-modular-monolith.md) | Monólito modular NestJS |
| [002](docs/adr/002-document-storage.md) | Filesystem + DocumentStorage |
| [003](docs/adr/003-cross-page-chunks.md) | Chunks multipágina rastreáveis |
| [004](docs/adr/004-async-document-processing.md) | Processamento assíncrono BullMQ + Redis |
| [005](docs/adr/005-semantic-retrieval.md) | Busca semântica na V0 |
| [006](docs/adr/006-embedding-provider.md) | OpenAI text-embedding-3-small com abstração |

## Evoluções após a V0
Coletor automático do portal da UFRRJ, busca lexical/híbrida, comparações experimentais e aprofundamento da escrita acadêmica.

## Como executar
Ainda não há aplicação executável. Instruções de instalação e execução serão documentadas conforme a implementação avançar.

## Autor
Nathan Martins
