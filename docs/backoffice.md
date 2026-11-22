# Backoffice local — gestão e acompanhamento de PDFs (V0)

## Abrir o painel

O backoffice é uma interface administrativa simples, servida pela própria API NestJS, sem build de frontend separado. **Acesso local e opcional**: a aplicação escuta apenas em `127.0.0.1`; não há autenticação nesta V0.

No `.env`:

```dotenv
BACKOFFICE_ENABLED=true
AUTO_PIPELINE_ON_UPLOAD=true
EMBEDDING_JOBS_ENABLED=true
AUTO_PUBLISH_DOCUMENTS=false
DOCUMENT_ACTIVATION_ENABLED=false
```

**Atenção a custos:** as duas flags de automação habilitam jobs que chamam a API de embeddings OpenAI (custo pago). A flag `AUTO_PUBLISH_DOCUMENTS=false` evita publicação no acervo global de busca, mas **não elimina custos de embeddings**. Se quiser somente cadastrar PDF sem processamento pago, configure `AUTO_PIPELINE_ON_UPLOAD=false` e `EMBEDDING_JOBS_ENABLED=false`.

Com Docker/Redis/PostgreSQL ativos e a chave OpenAI já configurada para processamento, execute:

```powershell
git pull origin main
npm run build
npm run start
```

Mantenha o worker existente em **outro terminal** com `npm run start:worker`. Se tiver alterado flags no `.env`, **reinicie API e worker**, especialmente antes de novos uploads.

Abra: **http://127.0.0.1:3000/backoffice**

## Interface validada e refinamentos (22/11/2026)

O usuário validou manualmente upload, filtros, atualização e acompanhamento de documentos no navegador local. Em seguida foram implementadas as melhorias TCC-42 (separação de estados) e TCC-43 (inspeção de documentos). Estas melhorias novas exigem nova validação local após atualizar e compilar o código.

A identidade visual da interface React agora utiliza **grafite noturno, prata névoa e laranja incandescente** na proporção visual de referência **60/30/10** (não um percentual obrigatório de pixels). Cores-base: grafite `#12151B`, prata `#DCE0E7` e laranja `#FF5A1F`. A referência aprovada usa áreas planas de prata nos indicadores, no painel de ingestão e nos documentos, com letras escuras sobre a prata, sidebar/fundo em grafite e CTA/etapas em laranja. **Sem textura metálica, glow, reflexos ou gradientes.** Estados de erro permanecem vermelhos por clareza. O layout mantém os dados reais: não inventar métricas, barra temporal, telas ou permissões a partir da referência.

### Identidade dos PDFs e progressão visual

A lista e o campo de ingestão usam o ícone PNG transparente `apps/backoffice/public/assets/pdf-document.png` (servido localmente em `/backoffice/assets/pdf-document.png` após o build Vite), no estilo da referência aprovada: folha cinza com canto dobrado e selo laranja "PDF", sem moldura escura.

O componente `apps/backoffice/src/components/PipelineTimeline.tsx` substitui as três barras independentes por uma **linha de três etapas conectadas**: Extração → Chunking → Embeddings. Ícones circulares distinguem concluído (check laranja), na fila/em execução (contorno ou indicador animado), aguardando (cinza) e erro (vermelho). Não é mostrado percentual fictício para extração ou chunking, pois seus jobs são observados por estados persistidos; o único progresso parcial numérico possível é a razão real embeddings armazenados/esperados.

Os badges da lista usam verde claro para publicado, azul-prata para indexado, laranja suave para fila/execução, cinza para aguardando e vermelho suave para falha. Os novos elementos mantêm contraste com os painéis prateados.

### Estados do painel

- **Aguardando:** upload sem processamento iniciado, ou execução sem job ativo e ainda sem índice completo.
- **Processando:** extração/chunking/embeddings em execução, ou execução enfileirada.
- **Indexados:** chunks completos e embeddings armazenados para a versão mais recente exibida.
- **Publicados:** o documento possui uma versão ativa no acervo MCP (pode ser uma versão histórica diferente da mais recente).
- **Erros:** falha registrada no processamento ou fila.

Os indicadores de indexados/publicados são informativos e não representam grupos mutuamente exclusivos. O campo legado `pending` continua no JSON do overview para clientes antigos, mas a interface usa `awaiting` e `processing`.

### Inspeção por documento (TCC-43)

Na lista, clique no nome do PDF ou no botão **Detalhes**. A nova tela disponibiliza:

1. **Páginas extraídas**, dez por vez, com texto real recuperado do PostgreSQL e alerta para páginas sem camada textual.
2. **Chunks e fontes**, dez por vez, contendo conteúdo, páginas de origem, offsets UTF-16 e indicador de embedding armazenado. O vetor em si não é exposto.
3. **Versões e metadados**, incluindo algoritmo, tamanho/overlap, tempos, status, hashes e referência à versão ativa do MCP.

Os endpoints locais, somente leitura, são:

```text
GET /backoffice/api/documents/:documentId
GET /backoffice/api/documents/:documentId/pages?extractionRunId=UUID&page=1
GET /backoffice/api/documents/:documentId/chunks?processingRunId=UUID&page=1
```

Histórico de até dez extrações e dez processamentos por extração por consulta; textos de páginas/chunks paginados em lotes de dez. A interface não dispara novos jobs, não cobra embeddings e não modifica a publicação. O backoffice continua protegido por `BACKOFFICE_ENABLED=true` e deve funcionar exclusivamente em loopback.

## O que a primeira versão permite

- **Upload PDF** (arrastar e soltar ou selecionar, até 15 MB): usa o `POST /documents` existente. Com automação habilitada, exibe confirmação explícita de custo e inicia o pipeline. A resposta de upload em fila não é apresentada como indexação concluída.
- **Visão geral:** documentos cadastrados, versões indexadas atuais, documentos publicados, aguardando e em processamento.
- **Progresso por documento:** número de páginas extraídas, chunks gerados, embeddings armazenados `N/M`, filas e falhas associadas. Os números são recuperados do PostgreSQL e da fila BullMQ. Atualiza a cada **5 segundos**. Como os embeddings podem ser persistidos ao fim de um lote, a contagem pode passar de `0/M` a `M/M` sem valores intermediários; não é um progresso temporal inventado.
- **Filtros e busca por nome:** todos, indexados, publicados, pendentes e erros.
- **Processamento manual de upload anterior:** quando a automação estiver habilitada e o documento não tiver uma extração, aparece `Iniciar processamento`. Não é permitido reiniciar automaticamente uma extração já criada para não duplicar cobranças ou confundir versões.
- **Publicar / Despublicar:** somente com `DOCUMENT_ACTIVATION_ENABLED=true` e conclusão da indexação. Usa as rotas administrativas e as validações transacionais já existentes, com confirmação sobre impacto no benchmark. Deixe **false** durante o benchmark sintético para não misturar corpora.

A API `GET /backoffice/api/overview` reúne os dados necessários para o dashboard; ambas as rotas do backoffice retornam indisponível com `BACKOFFICE_ENABLED=false`. O HTML está em `public/backoffice.html` e a compilação TypeScript não move esse arquivo: **execute sempre a API a partir da raiz do repositório**.

## Interface React + Tailwind CSS + shadcn/ui

A interface atual é desenvolvida em `apps/backoffice/` usando **React 19 + Vite + Tailwind CSS 4**, com componentes reutilizáveis no padrão open-source de **shadcn/ui** (Button, Card, Badge, Input, Progress via Radix). `components.json` permite evoluir a biblioteca usando o CLI oficial. A paleta e a composição são autorais; bibliotecas comerciais como Affect UI podem servir de referência de UX, mas blocos pagos não são copiados sem licença.

### Instalar e compilar uma vez

```powershell
git pull origin main
npm run backoffice:install
npm run backoffice:build
npm run build
```

Com `BACKOFFICE_ENABLED=true`, inicie ou reinicie a API Nest:

```powershell
npm run start
```

Abra **http://127.0.0.1:3000/backoffice**. A API serve os assets compilados de `apps/backoffice/dist`, sem necessidade de rodar outro servidor frontend. O HTML antigo em `public/backoffice.html` é mantido temporariamente como fallback até a versão React estar validada. Os assets ficam sob `/backoffice/assets/*`.

### Desenvolvimento com hot reload

Com a API Nest rodando em `127.0.0.1:3000`, abra um terminal na raiz e execute:

```powershell
npm run backoffice:dev
```

Acesse **http://127.0.0.1:5173/backoffice/**. O Vite encaminha `/documents` e `/backoffice/api` à API Nest, sem CORS cross-origin. A flag `BACKOFFICE_ENABLED=true` deve permanecer habilitada para consultar o snapshot.

**Observação:** `apps/backoffice` tem dependências npm próprias; o primeiro `backoffice:install` gera seu `package-lock.json` local. Para uma futura revisão reprodutível, adicione esse lock ao versionamento depois de confirmar o build da interface.

## Limitações / segurança

- Protótipo **somente para execução local** (servidor em loopback, sem usuários, senhas, CSRF, rate limiting ou logs de auditoria). Nunca publicar em internet, rede local compartilhada ou container com porta aberta sem autenticação, autorização, proteção CSRF, controles de custo e auditoria.
- Mostra a **última extração e o último processamento** por documento; não é um histórico completo de versões. Se uma versão anterior está publicada, o card pode mostrar a versão mais recente ainda sem publicação, enquanto a contagem geral ainda inclui o documento como publicado.
- A interface lê todas as entradas do banco (até 100 documentos mais recentes), incluindo atas fictícias e PDFs reais. A indexação dos reais com `AUTO_PUBLISH_DOCUMENTS=false` preserva as versões ativas do conjunto sintético.
- O dashboard não calcula métricas de Recall/MRR nem valida o gabarito do benchmark. A inspeção de páginas e chunks mostra o texto extraído, mas a diagramação original do PDF ainda precisa ser revisada visualmente em seu leitor de PDF.
- Não fornece controle de orçamento, interrupção segura de jobs, progresso temporal detalhado por token/chunk nem retries automáticos de falhas.

## Primeiro ciclo já validado via API (22/11/2026)

No banco de desenvolvimento, três PDFs reais estavam indexados mas ainda não publicados quando foi proposta esta interface:

| PDF | Páginas | Chunks | Embeddings |
| --- | ---: | ---: | ---: |
| Deliberação 522/2025 | 3 | 12 | 12/12 |
| Cronograma de auxílios 2026 | 1 | 5 | 5/5 |
| Calendário de Matrículas 2026.2 | 3 | 12 | 12/12 |

O backoffice precisa refletir esses estados ao abrir, sem reprocessar os PDFs.

**V0 do backoffice é somente o primeiro passo.** Evoluções possíveis: telas de versões e páginas, revisão de extração, histórico de jobs, métricas de custo, validação humana e autenticação antes de qualquer uso remoto.
