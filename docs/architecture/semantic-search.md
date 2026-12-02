# Recuperação semântica — implementação V0

O sistema usa embeddings `text-embedding-3-small` (1.536 dimensões) e **distância cosseno** no PostgreSQL/pgvector. A pontuação devolvida ao consumidor é `score = 1 - distance`; maior é melhor.

## Duas consultas, duas finalidades

### Busca global no acervo publicado

- **Rota REST:** `POST /search`, com `{ "query": "...", "limit": 5 }`.
- **Ferramenta MCP:** `search_documents(query, limit?)`, sem exigir UUID de documento.
- `CorpusSearchService` seleciona apenas a `ProcessingRun` ativa de cada documento, completa, pronta e indexada para o modelo V0. Se não houver corpus elegível, retorna vazio **sem cobrar embedding de consulta**.
- `PgvectorCorpusRanker` implementa `CorpusRanker` e produz o ranking global por similaridade.
- `CorpusSearchService` complementa hits com documentos e `ChunkSpan` e verifica a integridade das referências.

O ranking é um **top-k global de chunks** e não prova cobertura completa de documentos, votações ou tabelas. Há uma implementação de ranking na V0; BM25/RRF são possíveis evoluções, não requisitos atuais.

### Consulta explícita de uma versão

- **Rota REST:** `POST /processings/:processingRunId/search`, usada em testes e análises de versões.
- `SemanticSearchService` busca somente na `ProcessingRun` indicada, inclusive quando a versão não está publicada no acervo MCP.
- Esta rota facilita diagnósticos controlados e **não** faz parte da interface de consulta natural do agente.

As duas rotas REST exigem `SEMANTIC_SEARCH_ENABLED=true` em ambiente controlado e cada pesquisa com acervo elegível pode chamar a API OpenAI. O MCP exige `MCP_TOOLS_ENABLED=true` e, para buscas pagas, `MCP_SEARCH_ENABLED=true`. Ambas as APIs são locais e não possuem autenticação pública na V0.

## Referências verificáveis

Cada hit contém `chunkId`, `chunkIndex`, `content`, `score`, `document` e `sources[]`, com nome do arquivo e trecho/página de origem.

Os spans armazenam offsets **UTF-16**, início inclusivo/fim exclusivo; `validateSourceSpans` verifica que o texto extraído da `Page` coincide com os intervalos do `Chunk`, que não há lacunas e que as páginas pertencem à mesma extração. Inconsistências não são silenciosamente transformadas em citações.

A ferramenta MCP `get_page` lê a página integral **somente se pertencer à extração da versão atualmente publicada**. O agente produz a resposta final e deve conferir a fonte; o servidor MCP não gera a resposta textual.

## Testes e limitações

O projeto testa ranking, restrições de versão, embeddings simulados, spans multipágina e MCP stdio em `test/unit`, `test/integration` e `test/e2e`. A avaliação exploratória com PDFs reais está em [evaluation/README.md](../../evaluation/README.md).

Limitações conhecidas: busca vetorial não garante achar termos exatos ou todos os documentos relevantes; consultas repetidas podem gerar custos; a recuperação de texto PDF não garante fidelidade visual de tabelas. Não há reranking, mecanismo híbrido nem controle de acesso multiusuário.
