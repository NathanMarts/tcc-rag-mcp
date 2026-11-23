# Revisão de literatura orientada aos erros da recuperação V0 — 23/11/2026

## Objetivo e base empírica

Avaliar **intervenções documentadas na literatura** para as falhas observadas na primeira
medição real do TCC, sem inferir que ganhos de outros conjuntos se repetirão nos
cinco PDFs da UFRRJ.

**Baseline imutável:** `evaluation/baseline-real-v0-2026-11-23.md`,
26 perguntas, 29 evidências, 521 chunks; Macro Recall@5 = **0,8076923**,
Micro Recall@5 = **0,8275862**, MRR@5 = **0,5929487**,
Macro Recall@10 = **0,8461538**, MRR@10 = **0,5984432**;
SHA-256 do benchmark `e808a307103eaaadacdbed9cfc8c84f5af5b99d79fa83a889b0fc008530c92ec`.

**Diagnóstico confirmado, sem novas consultas pagas:** B04/B05: chunk 14 do Guia
contém ambas as âncoras, mas os dez resultados de cada pergunta são todos do
Regulamento; A03: gold no rank 7, com outros quatro chunks da mesma página
no Top-5; R01: gold chunk 0 fora do Top-10, mas págs. 6–7 possuem trechos
alternativos sobre a finalidade; R04: gold chunk 185 fora do Top-10, mas
rank 4, pág. 29, declara que a média final para aprovação é ≥ 5,0.

Não há **neste diagnóstico** evidência de fragmentação das **âncoras gold**:
todas aparecem inteiras em um `ChunkSpan` do documento esperado. Isso
não exclui problemas de layout ou semântica das tabelas.

## Trabalhos originais verificados

### Recuperação lexical, híbrida e fusão

1. **Thakur, N. et al. (2021). _BEIR: A Heterogeneous Benchmark for Zero-shot Evaluation of Information Retrieval Models_. NeurIPS Datasets & Benchmarks.** Estudo comparativo com 18 conjuntos e 10 sistemas. BM25 é um baseline lexical robusto; métodos de reranking e interação tardia têm bom desempenho médio zero-shot, com maior custo computacional. **Aplicação:** testar BM25 sobre os mesmos 521 chunks e compará-lo à V0 vetorial, sem alterar embeddings.
   - https://datasets-benchmarks-proceedings.neurips.cc/paper/2021/hash/65b9eea6e1cc6bb9f0cd2a47751a186f-Abstract-round2.html

2. **Cormack, G. V.; Clarke, C. L. A.; Büttcher, S. (2009). _Reciprocal Rank Fusion Outperforms Condorcet and Individual Rank Learning Methods_. SIGIR.** Combinação de rankings por RRF supera estratégias individuais testadas naquele trabalho; permite fundir BM25 e similaridade vetorial por posição, sem tentar comparar diretamente os scores de natureza diferente. **Aplicação:** RRF com parâmetro de fusão fixado antecipadamente (p.ex. `k=60`) e Top-30/50 candidatos de cada origem, preservando filtro aos cinco índices reais.
   - https://research.google/pubs/reciprocal-rank-fusion-outperforms-condorcet-and-individual-rank-learning-methods/
   - https://doi.org/10.1145/1571941.1572114

3. **Nogueira, R.; Cho, K. (2019). _Passage Re-ranking with BERT_. arXiv:1901.04085 (preprint, não confundir com artigo publicado em SIGIR).** Demonstra melhoria de ranqueamento em MS MARCO por reranker contextual aplicado sobre candidatos previamente recuperados. **Aplicação:** somente depois que a primeira etapa recuperar o documento/trecho correto dentro do pool; um reranker não resgata candidatos **ausentes**.
   - https://arxiv.org/abs/1901.04085

4. **Santhanam, K. et al. (2022). _ColBERTv2: Effective and Efficient Retrieval via Lightweight Late Interaction_. NAACL.** Recuperação neuronal com interação entre tokens e compressão de índice, alternativa mais expressiva a um embedding único por chunk, mas com custo e arquitetura adicionais. **Aplicação:** linha futura, não necessária para primeiro experimento V1.
   - https://aclanthology.org/2022.naacl-main.272/

### Contexto do documento e recuperação hierárquica

5. **Wang, K.; Reimers, N.; Gurevych, I. (2024). _DAPR: A Benchmark on Document-Aware Passage Retrieval_. ACL.** Estudo identifica em **53,5% de seus erros analisados** falta de contexto documental; testa BM25 híbrido e contextualização dos trechos. Observa também que **híbrido falha** em perguntas difíceis que exigem compreender contexto do documento. **Aplicação:** enriquecer candidatos com título/assunto/página e avaliar roteamento documental e ranking de chunks. **Não** aplicar 53,5% ao nosso corpus.
   - https://aclanthology.org/2024.acl-long.236/

6. **Xu, L. et al. (2025). _Equipping Retrieval-Augmented Large Language Models with Document Structure Awareness_. Findings of EMNLP.** RDR2 recupera e roteia por estrutura documental em tarefas complexas. **Aplicação:** testar caminho documento→seções/chunks preservando a possibilidade de múltiplos PDFs, especialmente na pergunta X01.
   - https://aclanthology.org/2025.findings-emnlp.1339/

7. **Shin, J. et al. (2026). _HiKEY: Hierarchical Multimodal Retrieval for Open-Domain Document Question Answering_. ACL.** Recuperação hierárquica grossa→fina, elementos relacionados e evidências estruturadas; autores reportam **ganho de recall de até 12,9% e QA de até 6,8% nos benchmarks do artigo**. **Aplicação:** referência a uma abordagem de maior escopo; não prometer essas taxas nem reproduzir todo o método na V1.
   - https://aclanthology.org/2026.acl-long.818/

### Tabelas e segmentação

8. **Smock, B.; Pesala, R.; Abraham, R. (2022). _PubTables-1M: Towards Comprehensive Table Extraction From Unstructured Documents_. CVPR.** Métodos supervisionados para detectar tabelas, reconstruir linhas/colunas e reconhecer sua estrutura. **Aplicação:** caso a auditoria revele perda de relações tabela/célula, comparar extração textual da V0 com conversão estruturada; não é o primeiro problema confirmado em B04/B05, cujo texto gold está indexado.
   - https://www.microsoft.com/en-us/research/publication/pubtables-1m/

9. **Yu, X.; Jian, P.; Chen, C. (2025). _TableRAG: A Retrieval Augmented Generation Framework for Heterogeneous Document Reasoning_. EMNLP.** Integra raciocínio sobre texto e tabelas com SQL; mostra ganho nos seus benchmarks de QA sobre documentos mistos. **Aplicação:** eventual avaliação de qualidade de respostas tabelares, não necessariamente necessária para recuperar primeiro o chunk 14 do Guia.
   - https://aclanthology.org/2025.emnlp-main.710/

10. **_Document Segmentation Matters for Retrieval-Augmented Generation_ (2025). Findings of ACL.** Estuda chunking orientado a coesão temática e reporta ganhos em Hits@k e respostas em benchmarks; **aplicação:** testar como experimento posterior, com índice V1 separado, quando a limitação do chunking estiver comprovada.
   - https://aclanthology.org/2025.findings-acl.422/

### Avaliação por relevância (evitar falso negativo)

11. **Järvelin, K.; Kekäläinen, J. (2002). _Cumulated Gain-Based Evaluation of IR Techniques_. ACM TOIS.** Fundamenta DCG/nDCG para avaliações por **graus de relevância**, não só identificação literal de uma âncora.
   - https://doi.org/10.1145/582415.582418

12. **NIST/TREC, _Relevance Judgments_.** Definição baseada em utilidade do resultado para a necessidade informacional e procedimento de **pooling** de candidatos de diferentes sistemas; relevância pode ser definida mesmo quando documento não é idêntico a um trecho previamente rotulado. A página da coleção antiga usa juízos binários; alguns tracks modernos admitem graus. **Aplicação:** julgar respostas alternativas no Top-10 (especialmente R01/R04) sem editar retroativamente o gabarito original.
   - https://trec.nist.gov/data/reljudge_eng.html
   - https://trec.nist.gov/pubs/trec30/papers/Overview-2021.pdf

## Ordem de experimentos proposta (hipóteses, NÃO resultados)

| Etapa | Tratamento | Hipótese testável | Métricas e cautelas |
| --- | --- | --- | --- |
| E0 | Vetorial V0 (já medido) | Baseline | Recall/MRR já congelados |
| E1 | **BM25 isolado**, sobre os **mesmos chunks** | B04/B05 passam a recuperar o Guia? | Mesmo gold; custo OpenAI zero; manter configurações de tokenização português fixas |
| E2 | **BM25 + vetorial por RRF** | A fusão cobre casos lexicais sem perder cobertura semântica? | Top-5/10, ranks, comparação por pergunta, latência. Pode exigir novos embeddings de consulta, pois o relatório V0 contém somente Top-10, não vetores |
| E3 | **Busca documento→chunk ou ranking com contexto documental** | O erro de seleção do Guia cai com título/metadados, sem prejudicar X01 entre PDFs? | Acerto de documento Top-1/3, Recall, MRR, erros por categoria |
| E4 | **Reranking neural após ampliar o recall de candidatos** | Melhora ordenação de A03/R04/R01? | Top-5/10, latência, custo; não corrige ausência do chunk gold no pool |
| E5 | **Reconstrução de tabelas / chunking estruturado** | Melhora perguntas tabulares sem perder semântica/proveniência? | Novo índice paralelo, hash e versão distintos; exige avaliação end-to-end |

**Nota sobre implementação PostgreSQL:** `tsvector` + `ts_rank_cd` constitui **Full-Text Search lexical**, não implementação literal do BM25. Para comparar com a literatura de **BM25**, usar implementação BM25 apropriada e documentar tokenização, parâmetros `k1`/`b` e normalização portuguesa, ou chamar o experimento honestamente de FTS lexical.

**Nota sobre RRF:** a posição deve ser calculada sobre um conjunto de candidatos
por método (p.ex. 30/50 cada), antes de truncar a saída final para K=5 ou K=10.
Se só houver Top-10 da busca vetorial salva, a fusão desse resultado truncado
será uma análise exploratória, não substituto do experimento completo.

## Protocolo de avaliação recomendado

- **Não substituir o baseline V0 publicado.** Registrar melhorias em arquivos de experimentos separados, com snapshot dos índices, consultas, data, modelo, parâmetros e rank traces.
- Introduzir, **antes de comparar as variantes finais**, juízos de relevância semântica separados da correspondência exata: 0 = irrelevante; 1 = contexto parcial; 2 = suficiente para responder. Revisar o Top-10 V0 e os candidatos adicionais de E1/E2 por *pooling*; se possível, segundo revisor independente, cego para método/rank. R04 na página 29 é candidato a relevância 2, mas o texto completo deve ser lido. R01, págs. 6–7, também requer julgamento.
- Reportar **ambas** as séries: a métrica gold estrita **original, imutável** e métricas com julgamentos ampliados (Hit Rate/MRR e nDCG@5/10). Não comparar resultados de duas versões de qrels sem explicitar a mudança.
- Separar **relevância do documento** da **suficiência da evidência** e da **correção da resposta do agente**. Medir erro de roteamento por PDF em B04/B05 de forma explícita.
- Com somente **26 perguntas** usadas para diagnóstico e seleção de métodos, ter atenção a **sobreajuste**. Criar novas perguntas de avaliação que não orientem os ajustes, e reportar variação por categoria + intervalo de confiança (bootstrap pareado por pergunta, se apropriado).
- Considerar custos de embeddings, RAM/índice, latência e publicação/versões. A biblioteca inteira possui 20 chunks, enquanto o Regulamento tem 472: isso pode influir no ranking, mas não é prova causal. **Não impor uma quota rígida de PDFs** sem medir a perda em consultas que exigem várias fontes.

## Hipóteses prioritárias para os erros observados

- **B04/B05:** testar **BM25**, fusão **RRF** e **recuperação contextualizada por documento**; não assumir que OCR/segmentação melhorada resolverá um resultado em que o gold já está em um chunk.
- **A03:** estudar **reranking** e associação evento/data na mesma página; gold foi recuperado em **rank 7**.
- **R01/R04:** **auditar relevância alternativa**; há trechos com resposta potencial em páginas diferentes das páginas gold, o que não é um erro de recuperação necessariamente. Preservar números da V0 como publicados.
- **X01:** preservar capacidade de obter evidência de dois PDFs; roteamento rígido para um único documento prejudicaria essa classe.

**Conclusão:** primeiro experimento de baixo custo e bem fundamentado:
BM25 lexical isolado + avaliação semântica em paralelo; depois híbrido RRF,
e somente então estrutura/reranking. As fontes sustentam as *abordagens*,
não asseguram melhoria numérica no corpus da UFRRJ.
