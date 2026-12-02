# Backlog do TCC — V0

**Atualizado:** 02/12/2026. **Entrega alvo da V0:** 31/12/2026.

**Foco do trabalho:** desenvolvimento e validação de um sistema modular de recuperação documental com RAG e MCP para documentos institucionais da UFRRJ. O objetivo **não** é comparar exaustivamente algoritmos de chunking, embeddings ou recuperação.

O [histórico detalhado dos incrementos de novembro](history/backlog-2026-11.md) foi preservado para rastreabilidade, mas os itens abaixo refletem o estágio atual do projeto.

## Concluído na implementação V0

- [x] Estrutura NestJS modular, Prisma, PostgreSQL 17 + pgvector, Redis/BullMQ e Docker Compose.
- [x] Upload e armazenamento local de PDFs, extração por página com pdfjs-dist e jobs assíncronos.
- [x] Chunking recursivo com `ChunkSpan` rastreável e estratégia injetável.
- [x] Geração de embeddings com `text-embedding-3-small`, armazenamento vetorial e ranking cosseno em pgvector.
- [x] Busca por versão e busca global no conjunto de documentos publicados.
- [x] MCP stdio: `list_active_documents`, `search_documents` e `get_page`.
- [x] Publicação/despublicação de versões indexadas, com validação antes da ativação.
- [x] Backoffice React local para upload, status, inspeção e publicação.
- [x] Testes unitários, de integração e E2E em CI (PostgreSQL/Redis isolados).
- [x] Benchmark exploratório real: 5 PDFs oficiais da UFRRJ, 26 perguntas, 29 âncoras e 521 chunks; métricas e limitações documentadas em [evaluation/baseline-real-v0-2026-11-23.md](../evaluation/baseline-real-v0-2026-11-23.md).

**Importante:** testes automatizados confirmam os cenários cobertos. Não substituem inspeção manual do documento e da qualidade das respostas do agente.

## Prioridades para concluir e apresentar a V0

- [ ] **V0-01 — Demo reproduzível:** validar localmente upload → extração → chunking → embeddings → publicação → busca MCP → resposta com PDF e página, com custos e flags registrados.
- [ ] **V0-02 — Robustez do agente:** verificar perguntas factuais, ambíguas, compostas e sem evidência; observar chamadas MCP e limitações de top-k. Não atribuir ao backend comportamento que depende do modelo/agente.
- [ ] **V0-03 — Revisão de evidências:** revisar manualmente páginas, tabelas e trechos normativos dos PDFs; documentar lacunas da camada textual, especialmente páginas vazias.
- [ ] **V0-04 — Metodologia e limitações:** documentar corpus, critérios de seleção, métricas exploratórias, evidências de referência e limitações da revisão não independente do gabarito.
- [ ] **V0-05 — Demonstração ao orientador:** preparar roteiro, exemplos verificáveis, arquitetura do sistema e decisões justificadas.
- [ ] **V0-06 — Escrita acadêmica:** problema, objetivos, trabalhos relacionados, metodologia, arquitetura, implementação, validação, resultados e limitações.

## Fora do escopo obrigatório (evoluções possíveis)

- [ ] Busca lexical BM25, busca híbrida RRF e reranking.
- [ ] Comparações de chunking (fixed-size, structure-aware, semantic etc.).
- [ ] Comparação de modelos de embeddings.
- [ ] Coletor automático de documentos do portal da UFRRJ.
- [ ] OCR, extração estruturada de tabelas e autenticação de uso público.
- [ ] Infraestrutura de produção: observabilidade avançada, orçamento por usuário, outbox/reconciliação e política de retenção completa.

## Onde consultar

- [Arquitetura atual](architecture/overview.md) e [modelo de dados](architecture/data-model.md).
- [Decisões arquiteturais (ADRs)](adr/README.md).
- [Operação do backoffice](backoffice.md) e [demonstração MCP](mcp-agent-demo.md).
- [Avaliação e benchmarks](../evaluation/README.md).
- [Histórico do backlog de novembro](history/backlog-2026-11.md).

A V0 pode estar funcional sem que todos os estudos experimentais imaginados inicialmente sejam implementados. Qualquer ampliação deve ser motivada por uma necessidade concreta e revista com o orientador.
