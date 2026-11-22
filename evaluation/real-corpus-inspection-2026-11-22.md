# Inspeção do corpus real da UFRRJ — 22/11/2026

**Status:** aquisição concluída (5/5 PDFs), inspeção automatizada de texto concluída, revisão manual de diagramação ainda pendente. A inspeção utilizou `PdfTextExtractor` (pdfjs-dist, sem OCR), o mesmo componente do worker. Nenhuma chamada à OpenAI ou indexação foi realizada.

**Resultados observados no relatório local `.test-results/real-corpus-inspection.json`:**

| PDF | SHA-256 | Páginas | Caracteres de texto | Alertas |
| --- | --- | ---: | ---: | --- |
| `ufrrj_matriculas_2026_2.pdf` | `14edd8ec4dedf330b312954214d61627ebf1a9c23775f5e6628f3a008bb8198b` | 3 | 4.140 | nenhum |
| `ufrrj_regulamento_graduacao_2023.pdf` | `5b49c984faad52b3060f7036762d1d5d47c31ed79f70d44c815bd7853fa14727` | 61 | 168.795 | pág. 1: EMPTY_TEXT_LAYER |
| `ufrrj_deliberacao_522_2025.pdf` | `240f474f5a90eb3e0af0c464ea8adeace75e42752ee7884d9be3c5dd188f3aea` | 3 | 4.190 | nenhum |
| `ufrrj_cronograma_auxilios_2026.pdf` | `e43eb6ec925334d425ab9d69b7a88848eb2d2eb8cd67eb13c5e68fe9d91c6ee8` | 1 | 1.897 | nenhum |
| `ufrrj_guia_biblioteca_central.pdf` | `a57bfa3be7c85ac9348c8b4b4947dd3cb2599160564e15934be71fc4986deef5` | 2 | 7.696 | nenhum |
| **TOTAL** | — | **70** | **186.718** | **1 página sem camada de texto** |

Do total de 70 páginas, 69 apresentaram algum conteúdo textual. Nenhuma página foi marcada por quantidade reduzida de texto nem por caracteres substitutos. Esses alertas são testes heurísticos, não verificam integridade semântica nem ordem de leitura.

## Pontos a conferir antes do benchmark

- **Regulamento, página 1:** a extração devolveu conteúdo vazio. Abrir visualmente a página no PDF para determinar se contém texto institucional relevante (p.ex., capa rasterizada) e registrar se é necessária transcrição/OCR ou se a omissão é aceitável para o corpus de estudo. Não presumir que esteja vazia ou que seja irrelevante.
- **Calendário de Matrículas, páginas 1–3; cronograma de auxílios, página 1:** comparar datas, eventos, colunas e linhas do PDF original com a saída do extrator. A ordem aproximada de leitura do pdfjs-dist pode alterar o significado de informações tabulares.
- **Guia da Biblioteca, página 2:** conferir colunas e palavras quebradas por hífen na extração (ex.: `mul- ta`). Isso afeta principalmente evidências literais e uma possível busca lexical.
- **Regulamento, páginas 39–40 e 45–49; Deliberação 522/2025, página 2:** comparar regras relacionadas a reintegração/matrícula e seus contextos, sem assumir que textos normativos de épocas diferentes sejam intercambiáveis.

## Próxima etapa controlada

1. Confirmar visualmente a primeira página do regulamento e amostrar as tabelas / regras acima.
2. Publicar os PDFs em um **acervo isolado das atas fictícias** para impedir contaminação do novo benchmark. Pode ser banco local de avaliação separado ou desativação documentada das versões sintéticas antes de comparar resultados. Não apagar a linha de base antiga.
3. Gerar embeddings com opt-in explícito (`AUTO_PIPELINE_ON_UPLOAD=true`, `EMBEDDING_JOBS_ENABLED=true`), sabendo que chamadas à API OpenAI podem ser cobradas. Preferir `AUTO_PUBLISH_DOCUMENTS=false` até conferência do processamento.
4. Criar perguntas e evidências novas com referências de documento e página real; registrar hashes e IDs das versões indexadas; **não reutilizar as 12 perguntas da base fictícia**.

A TCC-17 contempla aquisição, proveniência, integridade e inspeção preliminar; a validação científica do RAG em dados reais continua em tarefas de benchmark/avaliação.
