# Primeira linha de base real da recuperação semântica — 23/11/2026

**Situação:** primeira execução paga do benchmark real da V0, **realizada no computador do pesquisador em 23/11/2026**. Os números abaixo foram copiados da saída integral compartilhada pelo pesquisador, não recalculados independentemente do arquivo local `.test-results/real-retrieval-benchmark.json`. **Não confundir com os resultados do benchmark sintético** de 12 perguntas.

## Condições do experimento

| Configuração | Valor |
| --- | --- |
| Método | Busca semântica global exata por distância cosseno no pgvector |
| Embeddings | OpenAI `text-embedding-3-small`, 1536 dimensões |
| PDFs oficiais UFRRJ | 5 (70 páginas) |
| Chunks / embeddings persistidos | 521 / 521 |
| Chunking V0 | 500 caracteres, 100 de overlap |
| Perguntas | 26 |
| Evidências gold | 29 âncoras exatas em nome de PDF e página |
| Dataset | `evaluation/benchmark-real-v1.json`, versão `0.1.2`, `reviewStatus=reviewed` (aprovação pelo pesquisador responsável, com assistência; sem revisão cega independente) |
| SHA-256 do benchmark | `e808a307103eaaadacdbed9cfc8c84f5af5b99d79fa83a889b0fc008530c92ec` |
| Consulta | 26 embeddings de pergunta, uma busca Top-10 por pergunta; Top-5 é prefixo do mesmo ranking |
| Acervo | Cinco ProcessingRuns do corpus real, selecionados explicitamente; documentos não publicados no MCP e atas fictícias excluídas |
| Verificação local | `npm run eval:real:preflight` e `npm run eval:real:run` concluídos |
| Relatório detalhado (local, não versionado) | `.test-results/real-retrieval-benchmark.json` |

### Versões indexadas congeladas

| PDF | ProcessingRun ID | Chunks |
| --- | --- | ---: |
| `ufrrj_regulamento_graduacao_2023.pdf` | `4a84a5e5-ea4d-4cc0-8f6e-163e3ca0e94d` | 472 |
| `ufrrj_guia_biblioteca_central.pdf` | `38e636d9-99f6-446d-af69-72327318f5ee` | 20 |
| `ufrrj_matriculas_2026_2.pdf` | `fc4dc10d-dec8-4e1e-9cc9-d1c60759203f` | 12 |
| `ufrrj_cronograma_auxilios_2026.pdf` | `9031ae3e-92a3-4364-8fbb-ad81906d6640` | 5 |
| `ufrrj_deliberacao_522_2025.pdf` | `be51f5fb-d09e-40fb-afdb-265f81b44ba5` | 12 |

## Resultados observados

| Métrica | K=5 | K=10 | Diferença (K10 − K5) |
| --- | ---: | ---: | ---: |
| Macro Recall@K | 0,80769231 | 0,84615385 | +0,03846154 |
| Micro Recall@K | 0,82758621 | 0,86206897 | +0,03448276 |
| MRR@K | 0,59294872 | 0,59844322 | +0,00549451 |
| Hit Rate@K | 0,80769231 | 0,84615385 | +0,03846154 |
| Evidências cobertas | 24/29 | 25/29 | +1 |
| Perguntas com ao menos uma evidência recuperada | 21/26 | 22/26 | +1 |

**Definição do acerto:** um resultado é positivo apenas quando o trecho efetivamente citado pelo chunk contém a **âncora exata normalizada** e a associação PDF/página coincide com o gabarito. `Recall@K` e `MRR@K` não medem qualidade da resposta gerada pelo agente, nem precisão da tabela original no texto extraído.

## Diagnóstico de falhas iniciais

| ID | Assunto | Recall@5 | Recall@10 | Observação |
| --- | --- | ---: | ---: | --- |
| B04 | Empréstimo de alunos de graduação (tabela) | 0 | 0 | Página 2 do Guia; possível efeito de colunas ou ranking, **ainda não demonstrado** |
| B05 | Empréstimo de professores (tabela) | 0 | 0 | Mesma tabela do Guia; verificar se âncora inteira está contida em algum ChunkSpan |
| A03 | Data do resultado preliminar dos auxílios | 0 | 1 | Único caso em que aumentar K corrigiu a falha; está em algum rank 6–10 (posição exata exige relatório JSON) |
| R01 | Objetivo do Regulamento 2023 (página 2) | 0 | 0 | Pode ser ranqueamento ou cobertura estrita da âncora; hipótese ainda não testada |
| R04 | Média mínima para aprovação, art. 113 (página 30) | 0 | 0 | O segmento ancorado é mais longo; testar se a frase foi dividida entre chunks |

Os demais 21 itens atingiram Recall@5=1, inclusive a pergunta `X01` com evidências em **dois PDFs** e `M01` com três âncoras. Esses são **sucessos segundo as anotações**, não prova de que o agente sintetizou corretamente respostas completas.

### Interpretação e limitações

1. **Aumento de K:** Top-10 trouxe só mais uma evidência e aumentou MRR em ~0,0055. Não há justificativa suficiente para alterar imediatamente o Top-K padrão; avaliar custo de contexto e ruído antes disso.
2. **Tabela do Guia:** a extração da página 2 mescla colunas, com hifenizações e tabela apartada do título. Ainda **não está provado** que a falha B04/B05 foi causada pela extração; é necessário diferenciar cobertura do chunk e ranking.
3. **Regulamento longo:** representa 472/521 chunks (90,6%); a quantidade pode afetar concorrência no ranking, mas não podemos atribuir causalidade sem inspecionar os 10 resultados e os chunks gold.
4. **Avaliação exploratória:** 26 perguntas, corpus pequeno e selecionado, gabarito aprovado pelo autor após revisão assistida; não usar como estimativa generalizável.
5. **Métricas estritas:** fragmentação da âncora, sinônimos e relações de tabela não recuperadas como uma única string podem gerar falsos negativos. Uma resposta semanticamente correta sem a âncora literal não conta.
6. **Reprodutibilidade:** preservar os cinco hashes de PDF do `benchmark-real-v1.json`, a versão `0.1.2`, o SHA do dataset e os ProcessingRuns. **Não reindexar a V0 durante a análise**.

## Próximo diagnóstico (sem novas consultas pagas)

Usar o relatório local `.test-results/real-retrieval-benchmark.json` e a leitura local dos mesmos chunks e ChunkSpans para verificar:
- se as âncoras B04, B05, R01 e R04 aparecem integralmente em ao menos um chunk rastreável;
- se algum resultado Top-10 já aponta ao PDF/página gold porém **não** contém a âncora completa;
- se a evidência está presente em outro chunk **fora** do Top-10;
- a posição exata de A03 entre 6 e 10.

Somente depois escolher uma intervenção V1 (extração com layout de colunas, chunking estruturado, reescrita de consulta ou recuperação híbrida) e medir novamente em condições controladas, mantendo a V0 como linha de base.

**Fonte primária dos resultados:** saída de terminal `npm run eval:real:run` enviada em conversa pelo pesquisador em 23/11/2026. Para auditoria de ranking por pergunta, o arquivo local JSON precisa ser inspecionado.
