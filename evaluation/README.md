# Avaliação quantitativa da recuperação semântica — V0

**Primeira linha de base medida em 22/11/2026:** [Recall@5, MRR@5 e análise de falha da Q11](baseline-v0-2026-11-22.md). Os resultados foram medidos usando o conjunto sintético e quatro documentos ativos; não são uma avaliação do Copilot nem de documentos reais.

## Avaliação do corpus público real (em preparação)

O benchmark das atas fictícias continua em `benchmark-v0.json`. O novo conjunto
[`benchmark-real-v1.json`](benchmark-real-v1.json) possui 26 perguntas candidatas,
29 evidências e controle de identidade dos cinco PDFs (70 páginas / 521 chunks).
Ele **não substitui** nem mescla resultados do conjunto sintético.

O avaliador isolado consulta as cinco versões indexadas V0, **mesmo sem publicação
no MCP**, usando IDs, hashes, modelo e contagens verificáveis no banco local.
A verificação de âncoras não usa OpenAI:

```powershell
npm run build
npm run eval:real:preflight
```

Veja [instruções e limitações de revisão](README-real-benchmark.md).
O comando `npm run eval:real:run` é pago e fica bloqueado enquanto o gabarito
não tiver sido revisado (`reviewStatus: "reviewed"`). Nenhuma métrica real
foi obtida antecipadamente.

### Primeira execução real em 23/11/2026

A primeira execução controlada do corpus real foi concluída com 26 perguntas, 29 evidências anotadas e cinco PDFs indexados. Macro Recall@5 **0,8077**, MRR@5 **0,5929**, Macro Recall@10 **0,8462** e MRR@10 **0,5984**. Esses resultados são **distintos** dos do corpus sintético. Consulte [linha de base real com protocolo, hashes e falhas](baseline-real-v0-2026-11-23.md). A inspeção sem custo dos chunks e das falhas está disponível em `npm run eval:real:diagnose` (exige relatório local gerado pela execução anterior).

## Perguntas de pesquisa

Quão bem o mecanismo de busca semântica recupera **evidências verificáveis** do acervo documental? Esta avaliação mede **recuperação**, não a correção de respostas do Copilot, capacidade de esclarecimento ou veracidade da fonte.

## Dados e escopo

O arquivo [`benchmark-v0.json`](benchmark-v0.json) contém 12 perguntas e 14 evidências de referência para as atas fictícias 08, 09 e 10/2026 (3 PDFs, 3 páginas cada). Existem perguntas com uma e duas evidências, algumas cruzando PDFs; a ata 07 pode continuar ativa como documento distrator, mas não possui anotações positivas neste conjunto.

Cada evidência de referência é identificada por:
- nome original exato do PDF;
- número da página original;
- pequeno texto-âncora que deve aparecer **literalmente** naquela página (após normalizar espaços e caixa).

Os rótulos são uma **proposta inicial de gabarito** baseada nos PDFs sintéticos do laboratório; o comando de preflight verifica sua presença no banco de dados real, sem gastar tokens. Não afirmar que a referência está validada antes de rodar essa verificação. Um conjunto maior e revisão humana independente são necessários para conclusões científicas mais fortes. O arquivo de benchmark não deve ser indexado no RAG.

## Métricas

- **Recall@5 de evidências, por pergunta:** proporção das evidências anotadas recuperadas entre os cinco primeiros chunks. Um chunk só cobre uma evidência quando o mesmo PDF e a mesma página possuem o texto-âncora **no trecho efetivamente citado por ele** (`sources[].excerpt`). Se um chunk cobre duas evidências, ambas contam; se dois chunks repetem a mesma evidência, ela conta apenas uma vez.
- **Macro Recall@5:** média dos recalls individuais, atribuindo o mesmo peso a cada pergunta.
- **Micro Recall@5:** número total de evidências anotadas cobertas / total de evidências anotadas.
- **MRR@5:** média do recíproco da posição do **primeiro** chunk com ao menos uma evidência de referência. Sem resultados relevantes nas cinco primeiras posições, RR=0. Não confundir MRR com completude da resposta.
- **Hit Rate@5:** porcentagem de perguntas com pelo menos um chunk que cobre uma evidência anotada.

O algoritmo é implementado em [`src/evaluation/retrieval-metrics.ts`](../src/evaluation/retrieval-metrics.ts), com testes unitários de ranking, múltiplas evidências, deduplicação e agregação.

**Cuidados metodológicos:** este é um recall de **evidências de referência anotadas**, não recall de todos os chunks ou de todo o corpus. Consultas sem evidência conhecida devem ser avaliadas separadamente (precisão de abstenção, comportamento do agente). Uma âncora dividida entre dois chunks pode ser considerada ausente nesta medida estrita, mesmo que o agente consiga inferi-la combinando os dois; documentar esses casos. Os dados são sintéticos e o escopo pequeno, sem validade de generalização para PDFs reais da UFRRJ.

## Executar localmente

**Pré-requisitos:** Node.js e dependências instalados, projeto compilado, PostgreSQL do ambiente de desenvolvimento funcionando, ao menos as atas 08–10 totalmente indexadas e **com versões ativas publicadas**, modelo V0 `text-embedding-3-small`.

Na raiz do repositório:

```powershell
git pull origin main
npm run build
npm run eval:preflight
```

O preflight é **gratuito**: verifica que o índice existe, que há exatamente um documento ativo por nome de arquivo esperado, que suas páginas estão acessíveis e que cada texto-âncora do gabarito realmente está na página original. Se um trecho não for encontrado, o comando falha e informa a pergunta; **não rode a medição paga até corrigir as anotações**.

Depois de validar o preflight, com `OPENAI_API_KEY` no `.env`, execute conscientemente:

```powershell
npm run eval:run
```

Este comando chama a API OpenAI para gerar **um embedding por pergunta**, podendo consumir créditos, e faz a busca global real no PostgreSQL/pgvector com `limit=5`. Não requer API Nest, worker ou Copilot abertos; apenas o PostgreSQL e a chave. Se qualquer pergunta falhar, o script retorna erro — **não inventa métricas**.

O relatório JSON é salvo em `.test-results/retrieval-benchmark.json` (não versionado), contendo versão e SHA-256 do conjunto de perguntas, identificadores das versões ativas, data, modelo, métricas globais e resultados por pergunta. Para reprodutibilidade, registre também commit do código, configurações de chunking/embedding e ambiente de execução. Os resultados reais não são preenchidos antecipadamente.

## Diagnóstico isolado da Q11 (sem alterar a linha de base)

A Q11 falhou no experimento inicial: 0/2 evidências em top-5. Agora é possível estudar **se as evidências estão abaixo da quinta posição** e **se dividir a pergunta em duas buscas recupera ambas**, sem reindexar documentos e sem alterar `benchmark-v0.json`:

```powershell
git pull origin main
npm run build
npm run eval:diagnose-q11
```

O comando realiza **3 requisições para embeddings de consultas** (`text-embedding-3-small`): uma para a pergunta original (busca top-20, cujos prefixos top-5 e top-10 são medidos sem novas chamadas à OpenAI), e duas para perguntas mais específicas (top-5 cada). Exige `OPENAI_API_KEY` e documentos ativos; **pode gerar cobrança**. Não executa extração, chunking, reindexação nem publicação. Confere gratuitamente as duas âncoras de referência e as versões ativas antes da busca.

O relatório separado fica em `.test-results/q11-diagnostic.json` e registra todos os 20 chunks ranqueados, páginas, similaridades, quais âncoras foram realmente cobertas, Recall@5/10/20, métricas por subconsulta, tempos e o snapshot do corpus. Não substitui nem sobrescreve o relatório da linha de base `.test-results/retrieval-benchmark.json`.

A comparação **não é equivalente em orçamento**: a busca original usa um embedding e top-20, enquanto a decomposição usa dois embeddings e até dez chunks no total (cinco por subconsulta). Também é um experimento exploratório desenhado após observar a falha da Q11; deve ser posteriormente validado em consultas novas e não pode ser usado sozinho para declarar melhoria geral do sistema.


### Comparar Top-5 e Top-10 nas 12 perguntas (TCC-39)

Após o diagnóstico pontual da Q11, rode o experimento pareado sem alterar o gabarito nem os PDFs:

```powershell
git pull origin main
npm run build
npm run eval:compare-k
```

O script repete o preflight, executa **12 buscas Top-10 (12 chamadas de embeddings de consulta)** e calcula Recall@5/MRR@5 por prefixo dos mesmos rankings, bem como Recall@10/MRR@10. A comparação evita gerar outro embedding para o mesmo texto apenas para mudar K; mas consome créditos da OpenAI na execução. Salva `.test-results/retrieval-compare-k.json`, não sobrescrevendo o baseline. O relatório inclui os mesmos IDs de versões ativas e ranking por pergunta. Os valores de Top-5 podem diferir ligeiramente da execução histórica em caso de variação do embedding ou corpus; compare também hashes e versões registradas.

**Cautela:** como a ideia de ampliar K surgiu ao observar Q11, trata-se de uma avaliação exploratória no conjunto de desenvolvimento, não de validação independente. Top-10 recupera até o dobro de trechos e pode elevar custo de contexto do agente, mesmo sem dobrar chamadas de embeddings. Avalie relevância/ruído e tempo antes de mudar o padrão do MCP.

## Procedimento para evolução

1. **Congele** o conjunto de documentos, versão de processamento e rótulos antes de comparar algoritmos.
2. Registre Recall@5 e MRR@5 na linha de base atual.
3. Analise casos de falha por pergunta e mantenha separada a avaliação de respostas textuais/citações do agente.
4. Amplie o conjunto com mais perguntas, documentos públicos reais e revisão independente, evitando usar os mesmos dados exclusivamente para ajustar e avaliar o sistema.
5. Use um conjunto de desenvolvimento separado do conjunto final de teste para prevenir superajuste por experimentação.

## Critérios de aceitação desta etapa

- Métricas são calculadas por código testado, sem LLM avaliador.
- Todos os rótulos passam na validação contra páginas originais.
- Resultados refletem uma execução paga controlada e reprodutível do pipeline de recuperação.
- Relatório separa evidências recuperadas de evidências faltantes, e não atribui os resultados à geração da resposta do agente.
