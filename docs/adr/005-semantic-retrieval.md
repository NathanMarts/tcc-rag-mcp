# ADR-005 — Busca semântica na V0
- Status: Accepted
- Data da decisão: 17/11/2026

## Contexto
A V0 precisa recuperar fragmentos de PDFs públicos da UFRRJ a partir de perguntas em linguagem natural e retornar fontes verificáveis.

## Decisão
Implementar busca semântica sobre embeddings de chunks no PostgreSQL com pgvector. A pergunta é vetorizada pelo mesmo modelo/configuração dos documentos; os resultados são ordenados por similaridade e retornam texto, documento e páginas de origem. O módulo Retrieval concentra a lógica, reutilizável por REST e MCP.

## Alternativas
- Busca lexical/full-text search: útil para termos exatos, mas não priorizada na V0.
- Busca híbrida: combina sinais lexical e semântico, porém exige estratégia e avaliação adicionais.
- Elasticsearch: infraestrutura extra desnecessária ao escopo mínimo.
- Qdrant: mecanismo vetorial especializado, com filtros sobre payload e busca híbrida. Exigiria manter e sincronizar um serviço vetorial adicional com o PostgreSQL relacional.

## Consequências
Qualidade depende do modelo de embeddings e do chunking. Registrar métricas e conjuntos de perguntas para avaliação. Não apresentar similaridade como garantia de veracidade; o agente deve conferir as fontes.

## Evolução
Adicionar busca lexical e híbrida e comparar Recall@K, MRR ou outras métricas adequadas ao conjunto rotulado.

## Reavaliação bibliográfica — Qdrant vs pgvector (19/11/2026)

**Decisão ratificada:** manter PostgreSQL + pgvector na V0; Qdrant permanece uma alternativa para evolução e não entra na infraestrutura inicial. O critério principal é compatibilidade com o escopo e simplicidade operacional, **não** uma afirmação de superioridade de desempenho do pgvector.

### Evidências consultadas

1. Francisco Caneira (2026), *Análise Comparativa de SGBDV: Benchmark Experimental entre Qdrant, pgvector e ChromaDB*. Repositório de código e resultados: https://github.com/Applied-Intelligence-Hub/qdrant-pgvector-chroma-benchmark . Compara motores em cargas vetoriais de benchmark, inclusive 1 milhão de vetores de 128 dimensões. Resultados em escala maior não devem ser extrapolados para o corpus da V0.
2. Dušan Rajčević e Vladimir Šimović (2026), *Dedicated Vector Engines: An Empirical Performance Benchmark of PostgreSQL (pgvector) and Qdrant in Hybrid RAG Architectures*. Código e medições: https://github.com/dusanrajcevic/postgres-qdrant-hybrid-rag-benchmark . Compara pgvector/pgvectorscale e Qdrant em cenários de busca e filtragem relevantes para RAG; seu dataset, suas dimensões e sua infraestrutura não são equivalentes aos nossos.
3. Documentação oficial do pgvector: https://github.com/pgvector/pgvector . Suporte a buscas exatas e índices aproximados (HNSW, IVFFlat), filtros SQL e integração relacional.
4. Documentação oficial do Qdrant: https://qdrant.tech/documentation/overview/ e https://qdrant.tech/documentation/manage-data/indexing/ . Recursos especializados de pesquisa vetorial, filtros por payload e indexação.

### Interpretação para o TCC

- Benchmarks publicados mostram que o Qdrant pode ser mais eficiente em algumas cargas, especialmente com grande volume de vetores. **Não há demonstração de que isso se aplique automaticamente a PDFs institucionais da UFRRJ, com embeddings de 1.536 dimensões e consultas com proveniência.**
- PostgreSQL já é necessário para relacionamentos entre Document, ExtractionRun, Page, ProcessingRun, Chunk e ChunkSpan; com pgvector, o armazenamento de embeddings integra-se às transações e consultas existentes.
- Qdrant exigiria sincronização entre PostgreSQL e armazenamento vetorial separado, inclusive nas falhas, nas tentativas de reprocessamento e na ativação/rollback de versões.
- A implementação priorizará uma abstração `VectorStore` no módulo Retrieval para não acoplar as regras de negócio ao pgvector. Essa abstração é proposta de implementação, não um segundo banco obrigatório.
- A dimensão inicial de vetores é 1536, conforme ADR-006. O schema físico, migrations, índices e custos de consulta ainda exigem validação local.

### Limites da decisão

Esta é **uma decisão arquitetural apoiada por literatura e requisitos do projeto**, não resultado de benchmark local reproduzido. Não declarar Qdrant ou pgvector como universalmente mais rápido nem assumir que Recall@K de vizinhos vetoriais mede diretamente acerto de perguntas de RAG.

**Revisitar quando:** o volume ou latência real da V0 exigir; filtros vetoriais se tornarem gargalo; ou novos experimentos comparativos forem explicitamente aprovados.
