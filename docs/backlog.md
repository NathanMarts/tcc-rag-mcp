# Backlog do TCC

**Objetivo V0:** demonstração funcional até 31/12/2026. Itens são planejamento, não tarefas já concluídas.

## Épico 1 — Fundação
- [ ] TCC-01 — Estrutura inicial do projeto
- [x] TCC-02 — Decisões arquiteturais iniciais documentadas (ADRs 001–007)
- [ ] TCC-03 — PostgreSQL/pgvector, Redis e Docker
- [ ] TCC-04 — Modelo de dados: decisões aprovadas, schema.prisma inicial publicado; pendente validar Prisma/migrations/constraints

## Épico 2 — Ingestão
- [ ] TCC-05 — Upload de PDF
- [ ] TCC-06 — Extração com preservação das páginas
- [x] TCC-07 — Recursive Chunking: algoritmo, ChunkSpan, persistência, BullMQ e E2E concluídos para V0; 11 testes unitários, 7 de integração e 1 E2E aprovados localmente e CI verde em 21/11/2026. Melhoria futura: teste de encerramento real do worker e reconciliação de jobs perdidos.
- [ ] TCC-08 — Persistência e rastreabilidade

## Épico 3 — Indexação
- [x] TCC-09 — EmbeddingProvider OpenAI: contrato, adaptador HTTP, respostas validadas, retries e rate limits testados com mocks; 27 testes unitários locais e CI aprovada em 21/11/2026. Integração live fica como teste manual opcional e controlado.
- [x] TCC-10 — Armazenamento dos vetores: persistência transacional pgvector, identidade/configHash, proteção contra lotes incompletos e 3 novos testes de integração; 10 testes de integração locais e CI verde em 21/11/2026.
- [x] TCC-11 — Busca semântica: ranking cosseno por ProcessingRun, rota HTTP opt-in, validações, 47 testes unitários, 12 de integração e 1 E2E aprovados localmente; GitHub Actions verde em 21/11/2026.
- [x] TCC-12 — Resultados com referências: Document, ChunkSpan/Page, offsets UTF-16, multipágina e E2E validados; 49 unitários, 12 integração, 1 E2E e GitHub Actions verde em 21/11/2026.
- [x] TCC-31 — Geração assíncrona de embeddings: geração em lotes, integração HTTP/BullMQ/worker e E2E pgvector com provedor simulado validados (39 unitários, 10 integração, 1 E2E); CI verde em 21/11/2026. Proteções de custo, autenticação e concorrência entre gerações permanecem como melhorias futuras.

## Épico 4 — MCP
- [x] TCC-13 — MCP Server: SDK oficial TypeScript v2, transporte stdio e processo Nest isolado; build, protocolo e E2E reais aprovados na CI de 21/11/2026.
- [x] TCC-14 — search_documents: tool MCP registrada com schema Zod, reutiliza busca e fontes verificadas; tools/list, tools/call e validação de argumentos aprovados com cliente SDK; consulta live paga permanece opcional.
- [x] TCC-15 — get_page: tool MCP registrada, retorna Page.content original, identidade da extração e documento; E2E real stdio + PostgreSQL aprovado na CI.
- [x] TCC-16 — Teste com cliente/agente MCP: Inspector validou tools/list, get_page e search_documents com 12 embeddings reais em pgvector. GitHub Copilot (modo Agent no VS Code) executou search_documents e get_page via MCP em uma pergunta factual e produziu resposta correta com filename e página 2 do PDF sintético. Critério de integração com agente externo atendido; medir qualidade do ranking e evoluir chunking em tarefas posteriores.

## Épico 4.5 — Consulta em linguagem natural sem IDs (prioridade imediata)
**Decisão de escopo:** antes do backoffice, o usuário deve conseguir perguntar apenas em linguagem natural, sem informar `processingRunId` ou `pageId`. O agente usa o MCP e o backend escolhe as versões ativas e completamente indexadas do acervo; as referências técnicas ficam nos resultados, não nos argumentos exigidos do usuário.
- [x] TCC-32 — Gestão de versão ativa: publicação/desativação explícita de `ProcessingRun` READY e totalmente indexada, validação de vínculo com documento, troca/rollback transacional e endpoints administrativos locais com flag de segurança; testes unitários e integração na CI verde em 22/11/2026 (commit de8b5e73).
- [x] TCC-33 — Busca semântica global: POST /search usa versões ativas prontas e integralmente indexadas, ranking pgvector e limit globais, documentos/páginas/offsets verificáveis; exclui versões antigas e não publicadas. Testes unitários, integração PostgreSQL/pgvector, build, E2E e CI aprovados em 22/11/2026 (run 45016635176).
- [x] TCC-34 — Simplificar `search_documents` no MCP: schema e handler exigem somente `query`, com `limit` opcional; sem `processingRunId` no contrato do agente. `get_page` preservado. Testes unitários, protocolo SDK, E2E stdio e CI aprovados em 22/11/2026 (run 45016635176). Teste manual pelo Copilot sem UUID será parte da TCC-35.
- [ ] TCC-35 — Validação do agente: em 22/11/2026, teste de pergunta factual sem UUID aprovado (ata 07, resultado da votação); também executado teste de síntese entre quatro atas fictícias de novembro (07–10/2026): uma chamada search_documents limit=20, três chamadas get_page, seis decisões aprovadas relatadas com totais de votos e datas. O agente identificou caráter fictício das atas e não exigiu UUID. Ainda pendem citações explícitas de página na resposta final, conferência integral das seis decisões contra PDFs, cenários ambíguos/incompletos/sem evidência e outros testes de abrangência/versão. A política de diálogo pertence ao agente, não ao backend MCP. Teste adicional de ambiguidade em conversa nova: pergunta genérica 'Qual foi o resultado da votação?' com quatro atas ativas → search_documents(limit=5) + get_page → resposta direta da ata 07 (9/2/1), sem pedir desambiguação nem citar fonte; comportamento incorreto porque existem outras votações plausíveis no acervo. Hipótese a investigar: top-k de chunks não garante descoberta dos múltiplos candidatos, além da decisão do agente. Não marcar cenário ambíguo como aprovado. Reteste manual em 22/11/2026 após TCC-37: em conversa nova, pergunta 'Qual foi o resultado da votação?' → uma chamada list_active_documents, seguida de solicitação de esclarecimento com opções de atas. Critério de desambiguação aprovado nesse cenário; detalhe de UX: apesar de identificar quatro documentos, o agente mostrou opções explícitas somente para atas 08, 09 e 10 e agrupou o restante em 'Outro documento/tema'. Ainda pendem continuidade após escolha, citação de páginas, perguntas específicas/sem evidência e abrangência. Continuidade validada manualmente em 22/11/2026: após usuário selecionar Ata 08 na pergunta de desambiguação, Copilot executou search_documents(query contextualizada, limit=10) e get_page, respondeu com duas deliberações aprovadas (7/1/2 e 8/0/2), distinguiu a proposta de atendimento aos sábados sem votação e citou explicitamente ATA_FICTICIA_08_2026_Calendario_Matriculas, página 2. Critérios de manutenção de contexto e citação aprovados nesse cenário; ainda pendem validação ampla de cobertura e robustez de citações. Teste de ausência de evidência em 22/11/2026 aprovado no acervo de quatro atas: pergunta sobre aprovação de aeroporto em novembro de 2026, três buscas search_documents (limits 10, 20, 20) e list_active_documents; Copilot não inventou ata nem votação e declarou ausência de evidências. Melhorar a formulação para delimitar a conclusão ao corpus disponível, sem negar acontecimentos externos. Otimização pendente: chamadas semânticas repetitivas têm custo de embeddings.
- [x] TCC-37 — Descoberta de acervo para desambiguação: nova ferramenta gratuita `list_active_documents({})`, compartilhando elegibilidade com a busca semântica; `.mcp.json` atualizado e instruções do Copilot para esclarecer perguntas vagas, citar nome/página e declarar limites de exaustividade. Testes de contrato/integracão/stdio adicionados; **validar manualmente a nova conduta em conversa nova antes de fechar TCC-35**.
- [ ] TCC-36 — Backoffice administrativo mínimo **após** a consulta natural: upload de PDFs, ativação/desativação de versões e acompanhamento do processamento. Não faz parte do núcleo científico da recuperação.

## Épico 5 — Validação
- [ ] TCC-17 — Corpus público de testes: 5 PDFs oficiais reais da UFRRJ selecionados, URLs e páginas de origem documentadas em evaluation/corpus-ufrrj-manifest.json; script local npm run corpus:download validando PDF, tamanho, páginas e SHA-256, sem indexação nem custo OpenAI. **Aguardando download no ambiente do usuário, confirmação dos checksums, revisão da extração e congelamento do corpus antes de criar benchmark real.** Download local reportado em 22/11/2026: calendário 2026.2 (3 pág., 175554 B), regulamento (61 pág., 2611278 B), deliberação 522 (3 pág., 263811 B) concluídos; quarto PDF (edital PROAES) interrompeu com `fetch failed`, quinto ainda não foi tentado. Downloader revisado para registrar falhas, retry e continuar lote; validar novamente após `git pull` e execução local. Em 22/11/2026, comunicado oficial confirmou indisponibilidade do site DIMAE fora do campus; 4º item substituído por cronograma atualizado do Edital 01/2026 (PDF 1 pág. em portal.ufrrj.br), distinto do edital integral. Manifesto e guia atualizados; confirmar novamente o download dos itens 4 e 5 no computador do usuário.
- [ ] TCC-18 — Perguntas e evidências esperadas: conjunto sintético V0 com 12 perguntas e 14 âncoras de evidência versionado em evaluation/benchmark-v0.json; **preflight no PostgreSQL local aprovado em 22/11/2026**, mas ainda falta revisão humana independente das âncoras e ampliação para PDFs públicos reais. Não confundir com corpus público real.
- [x] TCC-19 — Registro de resultados: primeiro experimento live concluído em 22/11/2026 com 12 perguntas, 14 evidências e 4 documentos ativos. Macro Recall@5=0,9167; Micro Recall@5=0,8571 (12/14); MRR@5=0,6625; Hit Rate@5=0,9167. Q11 falhou nas duas âncoras; documentos e páginas corretos não apareceram no top-5. Diagnóstico e plano experimental em evaluation/baseline-v0-2026-11-22.md. Fix posterior captura no relatório todos os documentos ativos, inclusive distratores; confirmar CI antes de afirmar validação da correção.
- [ ] TCC-20 — Demonstração ao orientador

## Épico 6 — Qualidade e CI
- [x] TCC-26 — Estratégia de testes e CI aprovada (ADR-008)
- [x] TCC-27 — Vitest, lint, unitários e cobertura: 6 testes unitários aprovados
- [x] TCC-28 — Integração PostgreSQL/pgvector: 3 testes aprovados com banco isolado
- [x] TCC-29 — E2E upload → fila → worker → páginas: teste aprovado
- [x] TCC-30 — GitHub Actions: jobs Quality e Integration/E2E aprovados (confirmado pelo usuário)

## Evoluções pós-V0
- [ ] TCC-21 — Agente de coleta automática do portal
- [x] TCC-38 — Diagnóstico exploratório Q11 executado em 22/11/2026 (3 embeddings, corpus com quatro versões ativas estáveis): busca original Top-5 0/2; Top-10 2/2 (primeiro relevante rank 7, segundo rank 10); Top-20 2/2. Duas consultas específicas top-5 cada: 2/2 (ranks 4 e 1); original top-20 ~1217 ms, consultas separadas ~662+664 ms, sem medição de preço em moeda. Aumentar K de 5 para 10 resolveria **somente este caso**, sem mais embeddings; não mudar padrão global antes de avaliação controlada das 12 perguntas e de corpus independente.
- [ ] TCC-22 — Busca lexical e híbrida
- [x] TCC-39 — Comparação pareada Top-5 vs Top-10 concluída em 22/11/2026, 12 perguntas/14 evidências, 4 documentos ativos, mesmo SHA-256 do benchmark (1370749238be7fcfd43841ab6158d2f297933e2fe02dc07a079b8f83418f8912). Top-5: Macro Recall=0,9167, Micro Recall=0,8571 (12/14), MRR=0,6625, Hit Rate=11/12. Top-10: Macro/Micro Recall=1,0 (14/14), MRR=0,6744, Hit Rate=12/12. A melhora ocorreu somente na Q11 (ranks 7 e 10); 12 embeddings em vez de 24 graças ao experimento pareado. O resultado é exploratório em corpus sintético pequeno: manter default K=5 até validação de evidências, custos e perguntas inéditas em corpus real. Dados registrados em evaluation/baseline-v0-2026-11-22.md.
- [ ] TCC-23 — Comparação de estratégias de chunking
- [ ] TCC-24 — Comparação de modelos de embedding
- [ ] TCC-25 — Estudos experimentais e escrita acadêmica
