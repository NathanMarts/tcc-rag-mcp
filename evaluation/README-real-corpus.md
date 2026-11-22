# Corpus público real da UFRRJ — piloto TCC-17

Este piloto **não usa as atas fictícias** do benchmark V0. Selecionamos cinco PDFs públicos, obtidos de páginas oficiais da UFRRJ em 22/11/2026, com assuntos inter-relacionados e tamanhos distintos: matrícula, normas de graduação, alteração de regra acadêmica, auxílio estudantil e biblioteca.

A lista versionada de títulos, URLs, páginas-fonte e quantidade esperada de páginas (quando conhecida) está em [`corpus-ufrrj-manifest.json`](corpus-ufrrj-manifest.json).

| Arquivo local | Documento de origem | Uso experimental |
| --- | --- | --- |
| `ufrrj_matriculas_2026_2.pdf` | Calendário de Matrículas 2026.2, retificado | Prazos, data de abertura/encerramento, diferentes etapas |
| `ufrrj_regulamento_graduacao_2023.pdf` | Regulamento da Graduação aprovado pela Deliberação nº 117/2023 | Recuperação em PDF longo, matrículas, requisitos acadêmicos |
| `ufrrj_deliberacao_522_2025.pdf` | Deliberação nº 522/2025 sobre reintegração | Conflito/alteração normativa, relação com regulamentação anterior |
| `ufrrj_edital_auxilios_01_2026.pdf` | Edital nº 01/2026 COMAE/PROAES, novos bolsistas | Elegibilidade e regras de auxílio; leitura de condições |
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

### Falha de rede em apenas um PDF

O downloader não para no primeiro erro de rede: tenta novamente uma vez, registra a falha no comprovante e **continua baixando os próximos documentos**. Os PDFs válidos já presentes em `storage/corpus-real` são reutilizados nas execuções seguintes.

Caso o host `portalsba.ufrrj.br` retorne `fetch failed` (observado no quarto arquivo durante o download local em 22/11/2026), execute outra vez:

```powershell
git pull origin main
npm run corpus:download
```

Se o quarto documento continuar indisponível, abra a [página oficial do edital de auxílios 2026](https://portal.ufrrj.br/proaes-divulga-edital-2026-para-concessao-dos-auxilios-financeiros-e-nao-financeiro-a-alimentacao/) no navegador, use o link do edital e salve o PDF manualmente com o nome `ufrrj_edital_auxilios_01_2026.pdf` dentro de `storage/corpus-real`. Rode o mesmo comando novamente para validar a estrutura, páginas, integridade e SHA-256 do PDF manual. Se também falhar no navegador, mantenha o documento como pendente; não utilize qualquer arquivo sem procedência confirmada.

O comando grava `download-receipt.json` mesmo quando algum download falha, com arrays `documents` (itens validados) e `failed` (pendências com descrição e URL). O status de saída será diferente de zero enquanto houver pendências. Não marcar o corpus como completo nem realizar a comparação entre cinco PDFs antes da conferência do recibo.

**Importante:** só a disponibilidade pública não significa licença de redistribuição. Não fazer commit dos PDFs no repositório; versionar URLs, metadados e hashes. O downloader não faz upload, **não altera o índice, não publica versões, não chama a OpenAI e não cria gabaritos automaticamente**. Se houver erro de rede no Windows, use o link oficial no manifesto para baixar manualmente e salve na pasta com o nome correspondente.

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
