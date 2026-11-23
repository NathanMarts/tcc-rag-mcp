# Revisão assistida dos rótulos do benchmark real — 22/11/2026

**Estado:** preflight local **aprovado** para a versão anterior (26 perguntas, 28 evidências) e 521 chunks. **Após a revisão assistida, o JSON passou a ter 29 evidências; é obrigatório executar novamente o preflight.** Essa verificação automática comprova a presença das
âncoras nas páginas extraídas e integridade da seleção dos índices; **não comprova
por si só a resposta correta, relação entre células de tabelas ou julgamento humano
independente**. O SHA-256 do JSON da versão anterior informado no preflight foi:
`10d9c41e56dd0119f92ac5b7aea9cbcb68f918da5c2772ef81e89996aea84d70`.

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
| M01 | Matrícula OnLine da 1ª fase: **17/07/2026 a 26/07/2026** | Matrículas, 1 | **Rótulo ampliado**: marca título, início e fim; **aguarda novo preflight local** |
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
| D03 | **Ordinária**: matrícula cancelada e mais de 2 componentes restantes, sujeita a requisitos adicionais | Deliberação 522, 2 | Confere; âncora da frase precisa estar no trecho que inclua a modalidade |
| D04 | **Excepcional**: matrícula cancelada e até 2 componentes restantes, sujeita a requisitos adicionais | Deliberação 522, 2 | Confere; observar também os casos específicos do art. 7º |
| D05 | **Somente uma reintegração por matrícula de graduação** | Deliberação 522, 2 | Confere |
| R01 | Regulamento normatiza a organização acadêmica dos cursos de graduação | Regulamento 2023, 2 | Confere; p. 2 é a apresentação; o enunciado reaparece no art. 1º, p. 12 |
| R02 | **PROGRAD** exerce a coordenação geral | Regulamento 2023, 12 | Confere; art. 2º |
| R03 | Assiduidade em disciplina presencial: frequência **≥ 75%** | Regulamento 2023, 27 | Confere; art. 97 |
| R04 | Média final para aprovação **≥ 5,0** | Regulamento 2023, 30 | Confere; há disposição similar também na página 29 e frequência mínima como requisito separado |
| R05 | Na redação de 2023, reintegração era aceitação de ex-alunos não diplomados para o mesmo curso, mediante edital e vagas residuais | Regulamento 2023, 39 | Confere como **redação histórica**, não apresentar isoladamente como regra atual |
| X01 | Comparar a redação do art. 155/2023 com a **nova disciplina da Deliberação 522/2025**, que distingue ordinária e excepcional | Regulamento 2023, 39 + Deliberação 522, 2 | Confere como comparação de textos; **não** inferir vigência integral da versão 2023 |

## Pendências antes da medição

1. **M01:** foi adicionada a âncora `17/07/2026` (página 1), preservando a data final. **Reexecutar preflight** para validar a terceira âncora; o preflight não avalia relação semântica entre as células.
2. **B04/B05/M02/A02–A05:** uma data ou número solto na página **não assegura a relação com sua linha de tabela**. Registrar uma revisão dos chunks recuperados na análise de falhas, principalmente na página 2 do Guia, cujas colunas ficaram fora de ordem na extração.
3. **D03/D04:** as âncoras nominais para “mais de dois” e “até dois” devem ser interpretadas junto com os respectivos **arts. 4º e 5º**, não como números descontextualizados.
4. **R05/X01:** deixar claro que a Deliberação 522/2025 aprova novos procedimentos e altera o Regulamento; não misturar redação antiga com a norma posterior sem qualificar a data.
5. **Revisão independente:** conferir os 26 gabaritos contra o PDF original e documentar eventuais divergências. Somente depois alterar `reviewStatus` para `reviewed` em `benchmark-real-v1.json` e optar por executar `npm run eval:real:run`.

## Fontes oficiais inspecionadas

- Guia: https://institucional.ufrrj.br/biblioteca/files/2025/06/Guia-do-Usuario-BC-UFRRJ.pdf
- Matrículas: https://portal.ufrrj.br/wp-content/uploads/2026/06/calendario-matriculas-2026_2.pdf
- Cronograma auxílios: https://portal.ufrrj.br/wp-content/uploads/2026/04/cronograma-de-inscricao-auxilios-2026-atualizado.pdf
- Deliberação 522/2025: https://portal.ufrrj.br/wp-content/uploads/2025/12/delib_522_cepe_2025.pdf
- Regulamento da Graduação: https://portal.ufrrj.br/wp-content/uploads/2025/12/regumento_da_graduacao-ufrrj-cepe_20230629.pdf

**Cautela metodológica:** este benchmark mede recuperação de evidências textuais
em chunks, não acurácia de respostas de um agente ou capacidade de abstenção.
