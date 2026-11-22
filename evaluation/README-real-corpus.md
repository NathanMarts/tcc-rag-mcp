# Corpus público real da UFRRJ — piloto TCC-17

Este piloto **não usa as atas fictícias** do benchmark V0. Selecionamos cinco PDFs públicos, obtidos de páginas oficiais da UFRRJ em 22/11/2026, com assuntos inter-relacionados e tamanhos distintos: matrícula, normas de graduação, alteração de regra acadêmica, cronograma de auxílio estudantil e biblioteca.

A lista versionada de títulos, URLs, páginas-fonte e quantidade esperada de páginas (quando conhecida) está em [`corpus-ufrrj-manifest.json`](corpus-ufrrj-manifest.json).

| Arquivo local | Documento de origem | Uso experimental |
| --- | --- | --- |
| `ufrrj_matriculas_2026_2.pdf` | Calendário de Matrículas 2026.2, retificado | Prazos, data de abertura/encerramento, diferentes etapas |
| `ufrrj_regulamento_graduacao_2023.pdf` | Regulamento da Graduação aprovado pela Deliberação nº 117/2023 | Recuperação em PDF longo, matrículas, requisitos acadêmicos |
| `ufrrj_deliberacao_522_2025.pdf` | Deliberação nº 522/2025 sobre reintegração | Conflito/alteração normativa, relação com regulamentação anterior |
| `ufrrj_cronograma_auxilios_2026.pdf` | Cronograma atualizado de inscrições do Edital nº 01/2026 COMAE/PROAES | Prazos, prorrogações e extração de tabela; **não é o edital completo** |
| `ufrrj_guia_biblioteca_central.pdf` | Guia do Usuário da Biblioteca Central | Serviços, empréstimo, renovação, regras de uso |

## Baixar os arquivos (sem custo OpenAI)

Na raiz do repositório, no PowerShell, após instalar as dependências:

```powershell
git pull origin main
npm ci
npm run corpus:download
```

O script usa HTTPS diretamente nos domínios oficiais `*.ufrrj.br`, baixa os arquivos para `storage/corpus-real/` (ignorado no Git) e verifica:

- se o download retornou um PDF e cabe no limite de upload de 15 MB;
- se o PDF pode ser aberto e contém páginas;
- se a quantidade de páginas corresponde ao manifesto, quando declarada;
- o SHA-256 de cada arquivo, registrado em `storage/corpus-real/download-receipt.json`.

A execução é repetível: arquivos já existentes e válidos não são baixados novamente. Para baixar versões atualizadas, execute `npm run corpus:download -- --force` e preserve os checksums da versão anterior antes disso.

### Substituição de arquivo inacessível

Em 22/11/2026, os três primeiros PDFs foram baixados pelo usuário. O quarto arquivo originalmente proposto — texto integral do `Edital nº 01/2026`, hospedado em `portalsba.ufrrj.br` — não abriu nem no navegador. A própria universidade [informou em 16/11/2026](https://portal.ufrrj.br/rascunho-automatico-57/) que, por problemas técnicos, o site DIMAE não estava acessível fora do campus de Seropédica.

**Substituição explícita:** para manter um corpus de cinco documentos recuperáveis, o manifesto passou a apontar para o [cronograma atualizado de inscrição dos auxílios 2026](https://portal.ufrrj.br/wp-content/uploads/2026/04/cronograma-de-inscricao-auxilios-2026-atualizado.pdf), hospedado em `portal.ufrrj.br`, com **1 página**. É um documento complementar do mesmo processo seletivo, mas **não substitui juridicamente o edital integral** e não deve ser usado para perguntas sobre critérios de elegibilidade que não constem do cronograma.

Os PDFs válidos existentes em `storage/corpus-real` continuam sendo reutilizados. Depois de `git pull origin main`, execute `npm run corpus:download` novamente. O script tentará baixar os itens 4 e 5 com os novos URLs e gravará um recibo com hashes SHA-256. Se o novo PDF também não abrir, reporte o erro — não declare o conjunto completo ou reutilize dados do arquivo antigo.

**Importante:** só a disponibilidade pública não significa licença de redistribuição. Não fazer commit dos PDFs no repositório; versionar URLs, metadados e hashes. O downloader não faz upload, **não altera o índice, não publica versões, não chama a OpenAI e não cria gabaritos automaticamente**. Se houver erro de rede no Windows, use o link oficial no manifesto para baixar manualmente e salve na pasta com o nome correspondente.

## Inspecionar a extração de texto antes dos embeddings (TCC-17)

Após obter `Documentos válidos: 5/5`, execute:

```powershell
git pull origin main
npm run build
npm run corpus:inspect
```

O comando reutiliza o **mesmo `PdfTextExtractor` do worker**, sem OCR, internet, Redis, PostgreSQL ou chamadas pagas à OpenAI. Confere os hashes do recibo de download e o número de páginas de cada arquivo, extrai o texto de todas as páginas e marca páginas vazias ou suspeitamente curtas (menos de 80 caracteres não brancos), além de caracteres de substituição (�).

O relatório `.test-results/real-corpus-inspection.json` registra comprimento do texto, contagem aproximada de palavras, trechos iniciais e alertas por página. O diretório `.test-results/` fica fora do Git; **anexe o JSON na conversa para analisarmos as páginas problemáticas sem versionar inadvertidamente conteúdo integral**.

Uma página sem alertas não implica necessariamente leitura correta: colunas, tabelas e notas podem aparecer fora de ordem. O calendário e o cronograma precisam de conferência humana de datas, cabeçalhos e relações entre linhas; isso será importante ao construir as evidências de referência.

A inspeção não cadastra documentos no banco nem ativa versões. Só depois da revisão decidiremos sobre ingestão/indexação e preservação da linha de base fictícia.

**Inspeção efetiva realizada em 22/11/2026:** [5 PDFs, 70 páginas, 69 com camada textual, um alerta na página 1 do Regulamento](real-corpus-inspection-2026-11-22.md). O alerta não comprova perda de conteúdo relevante até a conferência visual. Revise também a estrutura das tabelas antes da avaliação acadêmica.

## Primeiro processamento controlado (apenas 1 PDF)

Para validar o pipeline completo com dados reais sem enviar logo as 61 páginas do Regulamento, usar primeiro o PDF pequeno `ufrrj_deliberacao_522_2025.pdf` (**3 páginas**). O `corpus:inspect` não consumiu embeddings; esta etapa **consumirá API OpenAI**.

No `.env` local:

```dotenv
AUTO_PIPELINE_ON_UPLOAD=true
EMBEDDING_JOBS_ENABLED=true
AUTO_PUBLISH_DOCUMENTS=false
```

Manter `OPENAI_API_KEY` configurada, reiniciar API e worker em terminais separados depois de `npm run build` e garantir que Postgres/Redis estejam ativos. Com `AUTO_PUBLISH_DOCUMENTS=false`, a nova versão não entra automaticamente no conjunto ativo de busca, evitando misturar dados reais ao benchmark sintético. **Essa flag não impede geração/cobrança de embeddings**, apenas evita publicação.

Em um terceiro terminal PowerShell, na raiz do projeto, executar **uma vez**:

```powershell
curl.exe -f -F "file=@storage/corpus-real/ufrrj_deliberacao_522_2025.pdf;type=application/pdf" "http://127.0.0.1:3000/documents"
```

A resposta HTTP inclui `id` e `processing.extractionRunId` quando o modo automático está habilitado. O worker completa extração, chunking e embeddings assincronamente. Verificar logs do worker e consultar:

```powershell
Invoke-RestMethod "http://127.0.0.1:3000/documents/<DOCUMENT_ID>/extractions/<EXTRACTION_RUN_ID>"
```

A consulta de extração mostra páginas e status, mas não garante sozinha que o embedding terminou. Para verificar o pipeline completo sem nova cobrança e sem repetir o upload, execute na raiz do projeto:

```powershell
git pull origin main
npm run build
npm run corpus:status -- 8e0ee3ab-ecf3-402a-a5fe-429cfef13829
```

Esse ID é a extração do primeiro PDF real cadastrada no laboratório em 22/11/2026; use o seu próprio `extractionRunId` para outros documentos. O comando usa Prisma para ler estado de extração, contagem de páginas, ProcessingRuns, quantidade de chunks, embeddings persistidos para o modelo V0 e publicação ativa. Não cria jobs nem chama a OpenAI. `indexed=true` junto de `published=false` significa que os vetores estão prontos, mas o documento real não foi incluído no acervo pesquisável — comportamento esperado com `AUTO_PUBLISH_DOCUMENTS=false`. Se não houver ProcessingRun, confira o worker e a fila de chunking antes de tentar novamente o upload.

**Resultado confirmado do primeiro teste (22/11/2026):** Deliberação nº 522/2025, documentId `c7199762-3d11-4a34-bd05-861ab9148aee`, extractionRunId `8e0ee3ab-ecf3-402a-a5fe-429cfef13829`, ProcessingRun `be51f5fb-d09e-40fb-afdb-265f81b44ba5`. Extração READY (3 páginas, 4.190 caracteres), chunking READY (12 chunks, tamanho 500/overlap 100), **12/12 embeddings armazenados**, `indexed=true`, `published=false`, sem erros. Primeiro PDF real inteiramente indexado, porém não publicado no acervo global.

**Próximo PDF sugerido:** `ufrrj_cronograma_auxilios_2026.pdf` (1 página), pois é pequeno e tabular. Mantenha `AUTO_PUBLISH_DOCUMENTS=false`, assegure API e worker ativos e envie-o **uma única vez**:

```powershell
curl.exe -f -F "file=@storage/corpus-real/ufrrj_cronograma_auxilios_2026.pdf;type=application/pdf" "http://127.0.0.1:3000/documents"
```

Depois use o novo `processing.extractionRunId` na consulta `npm run corpus:status -- <ID>`. Os próximos PDFs a processar são calendário de matrículas (3 páginas), guia da biblioteca (2) e **por último** o regulamento (61), para controlar gastos e diagnosticar problemas progressivamente. Antes de qualquer nova remessa, consulte `GET /documents` para evitar duplicar uploads. O benchmark anterior continua vinculado ao conjunto fictício de versões ativas.

**Não repetir o POST sem necessidade:** cada upload cria um registro e pode gerar embeddings pagos novamente. Os outros quatro PDFs só devem ser processados depois da verificação desse piloto. Quando formos avaliar, isolar corpus real de atas sintéticas por versões ativas ou banco separado, e registrar os hashes e as versões do processamento.

## Ingestão no RAG (outra etapa, com custo)

Após baixar e verificar os cinco arquivos, é possível fazer upload pelo endpoint local `POST /documents` com o campo multipart `file`. No modo `AUTO_PIPELINE_ON_UPLOAD=true`, com `EMBEDDING_JOBS_ENABLED=true` e `AUTO_PUBLISH_DOCUMENTS=true`, o sistema extrai, gera chunks e embeddings e publica os documentos. **Essa etapa pode consumir créditos pagos**. Portanto, não ativá-la automaticamente pelo downloader.

Para um controle experimental adequado, recomendamos:
1. congelar o conjunto de cinco PDFs (registrar hashes e fontes);
2. revisar a qualidade da extração PDF/página, especialmente o calendário tabular e o guia em colunas;
3. criar perguntas inéditas com evidências revisadas manualmente, separando treino/desenvolvimento e avaliação;
4. versionar um novo `benchmark-real-v1.json` sem editar o `benchmark-v0.json` sintético;
5. executar e comparar Recall@5, Recall@10 e MRR, conferindo citações e custo de contexto.

**Atenção à vigência:** o regulamento de 2023 tem uma deliberação posterior de 2025 que o altera em matéria de reintegração. A recuperação deve permitir indicar qual documento contém a regra e qual contém a alteração, sem supor que a versão antiga esteja integralmente vigente.

### Fontes oficiais

- [Portal UFRRJ — Calendário Acadêmico 2026](https://portal.ufrrj.br/2026/)
- [PROGRAD — Regulamento da Graduação](https://portal.ufrrj.br/pro-reitoria-de-graduacao/regulamento-da-graduacao/)
- [PROAES — Edital de auxílios 2026](https://portal.ufrrj.br/proaes-divulga-edital-2026-para-concessao-dos-auxilios-financeiros-e-nao-financeiro-a-alimentacao/)
- [Biblioteca Central — Documentos institucionais](https://institucional.ufrrj.br/biblioteca/a-biblioteca/dados/)
