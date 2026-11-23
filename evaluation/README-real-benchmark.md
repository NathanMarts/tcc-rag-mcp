# Benchmark real da UFRRJ — V0 (gabarito aprovado para avaliação exploratória)

Este experimento **não é o benchmark sintético**. O arquivo
[`benchmark-real-v1.json`](benchmark-real-v1.json) contém **26 perguntas e 29 evidências aprovadas pelo pesquisador responsável**
sobre os cinco PDFs públicos da UFRRJ. Há perguntas factuais, tabulares e uma comparativa
entre o Regulamento da Graduação de 2023 e a Deliberação 522/2025.

**Situação em 23/11/2026:** o preflight local da versão 0.1.2-draft passou (cinco índices, 26 perguntas, 29 evidências; SHA-256 anterior `7d7f3bc5c1df26067e3364043f27818d7a9f3d9ad536a800eb4b8e1b3a3d1c8c`). O pesquisador responsável **aprovou explicitamente o gabarito** após a revisão assistida das fontes oficiais. O estado agora é `reviewed` e a versão foi consolidada em **0.1.2**. **Aprovação do autor não é revisão cega independente**; a primeira medição continua sendo exploratória. Como o JSON foi alterado para registrar a aprovação, rodar novamente o preflight e registrar o **novo SHA-256** antes da medição paga. Detalhes em [revisão assistida](revisao-benchmark-real-2026-11-22.md).

## Proteção da linha de base e do corpus

- Os cinco documentos já estão indexados no backoffice: 70 páginas, 521 chunks e 521
  embeddings. **Não fazer novo upload, novo processamento ou OCR nesta avaliação**.
- Os PDFs reais continuam **não publicados** no MCP; as atas fictícias podem permanecer
  publicadas. O script executa SQL com filtro exclusivo nos cinco ProcessingRuns V0
  identificados pelos nomes de arquivos, SHA-256, páginas e contagens de chunks.
- Exige exatamente **um registro por filename** (se houver cópias, resolve-as antes),
  SHA-256 idêntico ao manifesto inspecionado, extração READY, versão de chunking
  READY, tamanho 500, overlap 100, unidade CHARACTER e todos os embeddings do
  modelo V0 presentes. Se houver mais de uma versão indistinguível, falha.
- Nenhuma rota REST nem configuração de publicação do MCP é modificada.
  `evaluation/benchmark-v0.json` e relatórios sintéticos permanecem intactos.

## Etapa 1 — preflight (grátis, recomendado agora)

Na raiz do projeto, com PostgreSQL ativo e `DATABASE_URL` configurado:

```powershell
git pull origin main
npm run build
npm run eval:real:preflight
```

Este comando lê exclusivamente o PostgreSQL, valida hash/versões e procura cada
trecho-âncora na **página exata extraída** pelo nosso pdfjs-dist. Não utiliza OpenAI,
Redis nem worker. **Um retorno com erro é informação útil**, não é motivo para refazer
embeddings: a ferramenta mostrará quais âncoras propostas não foram localizadas.

Conferir para cada pergunta:
1. Se a página e o trecho constam do PDF original e da extração atual.
2. Se o pequeno trecho realmente representa a resposta (especialmente células de tabelas
   e linhas separadas no Guia da Biblioteca).
3. Se referências normativas foram tratadas de acordo com sua data (regra de 2023 versus
   alteração de 2025); o benchmark mede evidência documental, **não** uma resposta jurídica
   atualizada automaticamente.
4. Se perguntas ambíguas, sem resposta ou cuja evidência foi perdida na extração precisam
   ficar num conjunto de análise separado, pois Recall/MRR com âncoras positivas
   **não mede abstenção**.

O pesquisador responsável aprovou o gabarito em 23/11/2026 e `reviewStatus` já está em `reviewed`. O **último preflight gratuito** deve ser repetido após essa alteração de metadados para registrar o hash final. **Preflight OK não substitui revisão humana independente**.

## Etapa 2 — medição (com gasto explícito em OpenAI)

Depois de aprovação explícita do pesquisador, novo preflight aprovado e confirmação consciente do consumo de API:

```powershell
npm run eval:real:run
```

O programa bloqueia execução paga enquanto `reviewStatus` não for `reviewed`. Com esse estado,
exige `OPENAI_API_KEY` e faz **26 embeddings de consultas** (um por pergunta),
cada busca Top-10 sobre somente os cinco índices reais fixados. Métricas Top-5
são calculadas sobre os cinco primeiros resultados do **mesmo ranking** e comparadas
com Top-10, sem dobrar requisições de embeddings.

Relatório: `.test-results/real-retrieval-benchmark.json` (ignorado pelo Git).
Registra SHA-256 do gabarito, IDs dos ProcessingRuns, SHA-256 dos cinco PDFs,
modelo, métricas agregadas, evidências faltantes e ranking/citações de cada questão.
Inclui limitação de que Recall de âncoras não equivale à exatidão das respostas
geradas pelo Copilot.

**Nota:** a aprovação é do próprio pesquisador; evitar afirmar validação independente em relatório acadêmico. Não foram geradas ainda métricas reais.

## Por que congelamos essa versão?

A página 2 do Guia da Biblioteca apresenta colunas reordenadas, palavras
hifenizadas e tabela distanciada do título durante a extração por texto.
Se corrigirmos extração ou chunking **antes** da medição, perderemos a linha de base
contra a qual seria possível testar uma V1 melhorada.

A inspeção anterior da página 1 do Regulamento identificou capa sem texto extraído;
a página 2 contém título e apresentação do regulamento. Por isso não há âncora na
página 1. Para comparar versões, preservar a versão antiga no banco.

## Fontes

A relação oficial de documentos e URLs está em
[`corpus-ufrrj-manifest.json`](corpus-ufrrj-manifest.json); hashes estão em
[`real-corpus-inspection-2026-11-22.md`](real-corpus-inspection-2026-11-22.md).
Para questões, consultar o documento original, não a resposta de um agente.
