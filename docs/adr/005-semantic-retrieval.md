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

## Consequências
Qualidade depende do modelo de embeddings e do chunking. Registrar métricas e conjuntos de perguntas para avaliação. Não apresentar similaridade como garantia de veracidade; o agente deve conferir as fontes.

## Evolução
Adicionar busca lexical e híbrida e comparar Recall@K, MRR ou outras métricas adequadas ao conjunto rotulado.
