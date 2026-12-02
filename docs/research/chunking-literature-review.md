# Revisão exploratória da literatura — Chunking para RAG

**Data:** 18/11/2026  
**Status:** registro histórico exploratório (18/11/2026), anterior à [ADR-007](../adr/007-recursive-chunking.md), que posteriormente aprovou Recursive Chunking para a V0. A proposta de comparação abaixo **não foi incorporada ao escopo obrigatório**.

## Motivação

Estudar estratégias de segmentação para atas, resoluções e demais PDFs institucionais públicos da UFRRJ, preservando evidências e referências de páginas. A ADR-003 já admite chunks multipágina rastreáveis; a estratégia de segmentação permanece em aberto.

## Taxonomia inicial

As famílias não são mutuamente exclusivas:

| Família | Descrição |
| --- | --- |
| Fixed-size | Corte por limite de caracteres/tokens |
| Sentence-based | Preserva limites de sentenças |
| Paragraph-based | Preserva limites de parágrafos |
| Recursive | Tenta separadores maiores antes de menores, com limite máximo |
| Sliding window / overlap | Replica contexto em janelas vizinhas; pode combinar com outros métodos |
| Structure-aware / layout-aware | Usa títulos, seções, artigos, listas e/ou estrutura de PDF |
| Semantic | Usa mudanças semânticas para estabelecer fronteiras |
| LLM-based | Um LLM determina fronteiras com base no conteúdo |
| Proposition-based | Reescreve/decompõe trechos em proposições factuais autocontidas |
| Hierarchical | Trabalha com unidades em vários níveis (ex.: seções e resumos) |
| Adaptive | Seleciona estratégia/tamanho conforme características do conteúdo |
| Late chunking | Muda a ordem entre contextualização por modelo e agregação dos vetores; depende de suporte do modelo |

**Nota:** RAPTOR é uma arquitetura de indexação e recuperação hierárquica, não simplesmente um splitter; late chunking é um paradigma de embeddings contextualizados, não só segmentação textual. Não confundir categorias.

## Referências encontradas

1. *Text Chunking Strategies for Retrieval-Augmented Generation: A Survey* (IEEE Access, 2026). DOI: https://doi.org/10.1109/ACCESS.2026.3742213 — revisão de 17 estudos primários entre 2024 e 2025.
2. *Is Semantic Chunking Worth the Computational Cost?* (Findings of NAACL, 2025): https://aclanthology.org/2025.findings-naacl.114/
3. *Dense X Retrieval: What Retrieval Granularity Should We Use?* (EMNLP, 2024): https://aclanthology.org/2024.emnlp-main.845/
4. *RAPTOR: Recursive Abstractive Processing for Tree-Organized Retrieval* (ICLR, 2024): https://proceedings.iclr.cc/paper_files/paper/2024/hash/8a2acd174940dbca361a6398a4f9df91-Abstract-Conference.html
5. *Late Chunking: Contextual Chunk Embeddings Using Long-Context Embedding Models* (arXiv, 2024): https://arxiv.org/abs/2409.04701
6. *Beyond Chunk-Then-Embed: A Comprehensive Taxonomy and Evaluation of Document Chunking Strategies for Information Retrieval* (preprint, 2026): https://arxiv.org/abs/2602.16974
7. *A Systematic Investigation of Document Chunking Strategies and Embedding Sensitivity* (preprint, 2026): https://arxiv.org/abs/2603.06976
8. *Adaptive Chunking: Optimizing Chunking-Method Selection for RAG* (LREC 2026): https://aclanthology.org/2026.lrec-1.903/
9. *Evaluating LLM-Based Retrieval-Augmented Generation for Soil Science Question Answering* (2026): https://www.mdpi.com/2078-2489/17/9/859

## Proposta de avaliação (não aprovada)

Comparar: fixed-size (baseline), recursive, structure-aware e semantic. Fixar conjunto de PDFs públicos, perguntas rotuladas e provedor de embeddings (`text-embedding-3-small` da ADR-006). Registrar dimensões, parâmetros, tokens e tratamento de páginas. Medir Recall@5, MRR, custo de processamento e precisão da rastreabilidade.

### Hipóteses a testar
- Structure-aware pode preservar artigos e seções em resoluções.
- Recursive pode ser um baseline eficiente sem depender de chamadas adicionais ao modelo.
- Semantic pode melhorar a coesão, mas a vantagem para recuperação não é garantida.
- Chunks multipágina devem preservar proveniência da informação ao cruzar limites.

## Próximos passos
1. Selecionar amostra de atas e resoluções reais.
2. Inspecionar estrutura e qualidade da extração de texto.
3. Definir parâmetros e critérios de avaliação controlados.
4. A escolha da V0 foi registrada posteriormente na ADR-007; esta lista é o plano exploratório original, não uma obrigação atual.

Esta é uma revisão exploratória inicial, não uma revisão sistemática nem afirmação de superioridade entre métodos.
