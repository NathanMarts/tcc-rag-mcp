# Revisão assistida dos rótulos do benchmark real — 22/11/2026

**Estado atualizado em 23/11/2026:** o usuário executou e aprovou o preflight local da versão **0.1.1-draft** (5 PDFs, 26 perguntas, 29 evidências, 521 chunks). A inspeção visual de páginas oficiais confirmou o conteúdo semântico proposto para as 26 questões; ao revisar a precisão do rótulo, foram feitos ajustes na versão **0.1.2-draft** para D03, D04 e R04. **O preflight 0.1.2-draft também foi aprovado em 23/11/2026; o pesquisador aprovou o gabarito em 23/11/2026 e o estado foi alterado para `reviewed`.** Essa verificação automática comprova a presença das
âncoras nas páginas extraídas e integridade da seleção dos índices; **não comprova
por si só a resposta correta, relação entre células de tabelas ou julgamento humano
independente**. O SHA-256 do JSON **0.1.1-draft** informado no preflight aprovado foi:
`6105bfd430c0ba6b5f641cf15a5a08df4ca966cda50201e47618bb6bc504e0ff`.
O hash da versão 0.1.2-draft aprovada localmente é registrado abaixo.

## Execução do preflight V0 real — 23/11/2026

O usuário executou localmente `npm run eval:real:preflight` na versão **0.1.2-draft** e compartilhou o resultado **Preflight OK: 5 PDFs reais, 26 perguntas, 29 evidências candidatas e 521 chunks**. O hash SHA-256 exato do benchmark reportado foi `7d7f3bc5c1df26067e3364043f27818d7a9f3d9ad536a800eb4b8e1b3a3d1c8c`. A execução informou que não realizou chamadas à OpenAI nem alterou publicação/indexação. Estes dados são **resultado reportado do ambiente local** e ainda não uma execução do experimento de recuperação.

| Documento | ProcessingRun V0 | Chunks |
| --- | --- | ---: |
| `ufrrj_regulamento_graduacao_2023.pdf` | `4a84a5e5-ea4d-4cc0-8f6e-163e3ca0e94d` | 472 |
| `ufrrj_guia_biblioteca_central.pdf` | `38e636d9-99f6-446d-af69-72327318f5ee` | 20 |
| `ufrrj_matriculas_2026_2.pdf` | `fc4dc10d-dec8-4e1e-9cc9-d1c60759203f` | 12 |
| `ufrrj_cronograma_auxilios_2026.pdf` | `9031ae3e-92a3-4364-8fbb-ad81906d6640` | 5 |
| `ufrrj_deliberacao_522_2025.pdf` | `be51f5fb-d09e-40fb-afdb-265f81b44ba5` | 12 |

**Estado após o preflight anterior:** seleção e presença de todas as âncoras validadas tecnicamente. O pesquisador responsável **aprovou explicitamente o gabarito em 23/11/2026**, após revisão assistida; o JSON foi atualizado para `version: 0.1.2` e `reviewStatus: reviewed`. **Não houve revisão cega independente e ainda não há métricas reais de Recall/MRR.** Como a aprovação altera o SHA-256 do JSON, é preciso rodar mais uma vez o preflight para registrar o hash final.

Esta planilha textual é uma **auditoria assistida com os PDFs oficiais**,
não a revisão independente final. Cada número de página corresponde à página
física 1-based do PDF, não à paginação impressa do regulamento.

| ID | Resposta esperada no PDF original | PDF/página | Conferência assistida |
| --- | --- | --- | --- |
| B01 | Multa por atraso: **R$ 1 por obra e por dia** | Guia BC, 2 | Confere |
| B02 | Até **3 renovações consecutivas** pelo Meu Pergamum; a próxima exige o livro no balcão | Guia BC, 2 | Confere |
| B03 | Obra reservada aguarda retirada por **48 horas** | Guia BC, 2 | Confere |
| B04 | Graduação e CTUR: **2 itens por 7 dias** | Guia BC, 2 | Confere; conferir vínculo entre células da tabela no chunk |
| B05 | Professores: **4 itens por 30 dias** | Guia BC, 2 | Confere; conferir vínculo entre células da tabela no chunk |
| M01 | Matrícula OnLine da 1ª fase: **17/07/2026 a 26/07/2026** | Matrículas, 1 | **Confirmado**: título, início e fim apareceram no preflight 0.1.1 e na tabela visual |
| M02 | Re-Matrícula, 2ª fase: termina **05/08/2026** | Matrículas, 2 | Confere; verificar o vínculo com a linha |
| M03 | Atividades que não formam turmas: **TCCs e Monografias**, entre outras | Matrículas, 2 | Confere |
| M04 | **Matrícula Extraordinária Inter Campi** | Matrículas, 2 | Confere |
| M05 | **Consolidação de Turmas**, 14/12 a 19/12/2026 | Matrículas, 3 | Confere |
| A01 | **Não**: documento afirma que todas as etapas serão online | Auxílios, 1 | Confere |
| A02 | Inscrição online prorrogada até **20/04/2026, às 12h** | Auxílios, 1 | Confere; não confundir com entrega digital de documentos, também prorrogada, mas até 14h |
| A03 | Resultado preliminar: **17/06/2026** | Auxílios, 1 | Confere |
| A04 | Resultado definitivo após julgamento de recursos: **26/08/2026** | Auxílios, 1 | Confere |
| A05 | Acesso ao RU como bolsista: **15/09/2026** | Auxílios, 1 | Confere |
| D01 | Revoga a **Deliberação nº 659/2022-SAOC** | Deliberação 522, 1 | Confere |
| D02 | Modalidades: reintegração **ordinária** e **excepcional** | Deliberação 522, 2 | Confere |
| D03 | **Ordinária**: matrícula cancelada e mais de 2 componentes restantes, sujeita a requisitos adicionais | Deliberação 522, 2 | Conferido visualmente (art. 4º). A pergunta foi restringida à **regra geral**; art. 7º também prevê casos excepcionais |
| D04 | **Excepcional**: matrícula cancelada e até 2 componentes restantes, sujeita a requisitos adicionais | Deliberação 522, 2 | Conferido visualmente (art. 5º). A pergunta foi restringida à **regra geral**; art. 7º amplia casos específicos |
| D05 | **Somente uma reintegração por matrícula de graduação** | Deliberação 522, 2 | Confere |
| R01 | Regulamento normatiza a organização acadêmica dos cursos de graduação | Regulamento 2023, 2 | Confere; p. 2 é a apresentação; o enunciado reaparece no art. 1º, p. 12 |
| R02 | **PROGRAD** exerce a coordenação geral | Regulamento 2023, 12 | Confere; art. 2º |
| R03 | Assiduidade em disciplina presencial: frequência **≥ 75%** | Regulamento 2023, 27 | Confere; art. 97 |
| R04 | Condição geral de aprovação: média final **≥ 5,0** e frequência presencial **≥ 75%** | Regulamento 2023, 30 | Conferido visualmente (art. 113). A âncora foi **refinada** para o trecho que se inicia em 'São condições de aprovação', distinguindo-o da regra específica da prova opcional (art. 111); exige novo preflight |
| R05 | Na redação de 2023, reintegração era aceitação de ex-alunos não diplomados para o mesmo curso, mediante edital e vagas residuais | Regulamento 2023, 39 | Confere como **redação histórica**, não apresentar isoladamente como regra atual |
| X01 | Comparar a redação do art. 155/2023 com a **nova disciplina da Deliberação 522/2025**, que distingue ordinária e excepcional | Regulamento 2023, 39 + Deliberação 522, 2 | Confere como comparação de textos; **não** inferir vigência integral da versão 2023 |

## Pendências antes da medição

1. **M01:** título, início e fim foram confirmados no preflight 0.1.1 e por inspeção visual da página 1. A existência das âncoras não garante que o chunk preserve a relação entre as células.
2. **B04/B05/M02/A02–A05:** uma data ou número solto na página **não assegura a relação com sua linha de tabela**. Registrar uma revisão dos chunks recuperados na análise de falhas, principalmente na página 2 do Guia, cujas colunas ficaram fora de ordem na extração.
3. **D03/D04:** perguntas atualizadas para citar os respectivos **arts. 4º e 5º** e a regra geral. A classificação não substitui análise de **casos específicos do art. 7º**. Conferir na avaliação de chunks se o contexto permite vincular modalidade e quantidade.
4. **R05/X01:** deixar claro que a Deliberação 522/2025 aprova novos procedimentos e altera o Regulamento; não misturar redação antiga com a norma posterior sem qualificar a data.
5. **Aprovação:** o pesquisador responsável aprovou explicitamente o conjunto em 23/11/2026. **A aprovação do autor não constitui revisão cega independente**; reportar essa limitação no TCC. `reviewStatus` já é `reviewed`. Executar o preflight uma última vez para registrar o SHA-256 final após a mudança de metadados. Só então executar conscientemente `npm run eval:real:run`, que gera embeddings de consultas pagos.

## Fontes oficiais inspecionadas

- Guia: https://institucional.ufrrj.br/biblioteca/files/2025/06/Guia-do-Usuario-BC-UFRRJ.pdf
- Matrículas: https://portal.ufrrj.br/wp-content/uploads/2026/06/calendario-matriculas-2026_2.pdf
- Cronograma auxílios: https://portal.ufrrj.br/wp-content/uploads/2026/04/cronograma-de-inscricao-auxilios-2026-atualizado.pdf
- Deliberação 522/2025: https://portal.ufrrj.br/wp-content/uploads/2025/12/delib_522_cepe_2025.pdf
- Regulamento da Graduação: https://portal.ufrrj.br/wp-content/uploads/2025/12/regumento_da_graduacao-ufrrj-cepe_20230629.pdf

**Cautela metodológica:** este benchmark mede recuperação de evidências textuais
em chunks, não acurácia de respostas de um agente ou capacidade de abstenção.

## Registro da inspeção visual de fontes oficiais (23/11/2026)

Foram reabertos e conferidos os cinco PDFs oficiais constantes do manifesto do corpus, incluindo as três páginas do calendário de matrículas, o cronograma de auxílios, as duas páginas relevantes da Deliberação 522/2025, a página 2 do Guia da Biblioteca e as páginas físicas 12, 27, 30 e 39 do Regulamento de 2023. As 26 respostas esperadas acima estão coerentes com essas fontes. **Isso é revisão assistida pelo agente, não substitui revisão independente por pesquisador humano.**

Dois achados precisam constar da análise de falhas:
- No Guia da Biblioteca, os dados de empréstimo estão em uma tabela central da página 2, mas o texto extraído muda a ordem de leitura em colunas. Uma âncora presente na página não garante que o chunk contenha o contexto da linha.
- No Regulamento, o art. 111 da página física 30 fala da prova opcional; o art. 113, também na mesma página, estabelece as condições gerais de aprovação. A nova âncora de R04 foi escolhida para reduzir ambiguidade.

Também se registram ressalvas de vigência: a Deliberação 522/2025 altera o regulamento em matéria de reintegração. R05 e X01 avaliam comparação histórica e não são orientação jurídica individual.

## Aprovação do gabarito (23/11/2026)

O pesquisador responsável confirmou expressamente **“aprovo”** para as 26 perguntas e 29 evidências, após receber a ficha de revisão semântica e o preflight da versão 0.1.2-draft. O conjunto aprovado preserva nomes de PDFs, páginas, âncoras, hashes de documentos e versões do corpus. A aprovação alterou somente os metadados do JSON (versão, estado, descrição e registro da aprovação), não as 26 perguntas nem as 29 evidências.

**Classificação metodológica:** conjunto de avaliação exploratória revisado pelo autor com assistência técnica; **não** foi submetido a validação independente. A execução de Recall/MRR permanece pendente.
