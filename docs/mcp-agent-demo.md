# Demonstração do RAG + MCP com um agente externo

## Objetivo

Conectar o servidor MCP local (transporte `stdio`) ao agente do GitHub Copilot no VS Code e demonstrar respostas geradas por um agente a partir de evidências documentais verificáveis. O MCP expõe apenas ferramentas de recuperação de trechos e de páginas; **não gera respostas finais**.

## Pré-requisitos

- Repositório aberto na pasta raiz no VS Code com GitHub Copilot habilitado e modo de agente disponível.
- Node.js, dependências instaladas, build atualizado (`npm run build`) e PostgreSQL/pgvector do Docker em execução (`docker compose up -d`).
- Arquivo local `.env` (não versionado) com `DATABASE_URL` apontando para o banco em que o PDF foi processado e `OPENAI_API_KEY` válida.
- Pelo menos uma `ProcessingRun` com status `READY`, 100% dos embeddings armazenados e `indexed: true`.

Para confirmar uma versão indexada:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/processings/<PROCESSING_RUN_ID>/embeddings
```

O GET acima exige a API REST iniciada; o agente MCP em si **não** precisa que a API REST nem o worker estejam ativos para consultar uma versão já indexada.

## Configuração do host

O arquivo [`.mcp.json`](../.mcp.json) na raiz segue o formato portável do Copilot (`mcpServers`), apontando para `node dist/mcp/main.js`. O host inicia seu **próprio** processo MCP, carrega o `.env` do projeto e configura `MCP_TOOLS_ENABLED=true` e `MCP_SEARCH_ENABLED=true`.

No VS Code, abra o Chat, selecione o agente Copilot e verifique as ferramentas do servidor `tccRag`. Se o servidor não aparecer automaticamente, use `Ctrl+Shift+P` → `Chat: Open Customizations` → `MCP Servers` e confirme o carregamento da configuração da pasta de trabalho. Consulte a documentação atual do VS Code para configuração e confiança do servidor.

> **Atenção a custos:** cada execução de `search_documents` cria um embedding da consulta por meio da API OpenAI e gera cobrança independente da assinatura ChatGPT ou do Copilot. Não há chave no `.mcp.json`. Não compartilhe nem versione o `.env`. O agente Copilot pode ter limites/cobrança próprios.

## Teste manual reproduzível

Envie ao agente:

> Use apenas as ferramentas MCP do servidor tccRag para responder. Pesquise exclusivamente na ProcessingRun `<PROCESSING_RUN_ID>` com `search_documents` (limit=3) e, se necessário, confirme a evidência original com `get_page`. Pergunta: "Qual foi o resultado da votação?". Dê resposta curta e cite nome do PDF, número da página e trecho que a sustenta. Não use seu conhecimento prévio nem arquivos do workspace para responder. Se as ferramentas não forem executadas, informe isso e não invente a resposta.

Confirme na interface de execução de ferramentas que o agente realmente chamou `search_documents` e, quando aplicável, `get_page`. A mera resposta textual plausível **não** é evidência de integração.

Para o PDF sintético utilizado nos testes de desenvolvimento, a referência esperada é **9 votos favoráveis, 2 contrários e 1 abstenção, página 2**. Esse conteúdo é fictício e não descreve votação real.

## Critérios de aceitação

1. Copilot descobre `search_documents` e `get_page` por MCP, sem uso do Inspector.
2. Uma pergunta leva a pelo menos uma chamada real `search_documents` com `processingRunId` explícita.
3. O agente responde com base em `results[].content` e indica `document.originalFilename` e `sources[].pageNumber`; idealmente chama `get_page` para verificar.
4. A resposta não atribui fontes inexistentes e identifica quando não há evidência suficiente.
5. Documentar a evidência da execução (print ou transcrição redigida, sem credenciais).

## Solução de problemas

- **Servidor não encontrado:** confirme que o VS Code abriu a raiz do repositório, o build `dist/mcp/main.js` existe e a configuração `.mcp.json` foi carregada pelo host Copilot (não confundir com o formato legado `.vscode/mcp.json`).
- **Ferramentas desabilitadas:** verifique as variáveis `MCP_TOOLS_ENABLED` e `MCP_SEARCH_ENABLED` do processo iniciado pelo host; ambas são definidas no arquivo portável para esta demonstração.
- **Banco vazio ou versão não encontrada:** valide `DATABASE_URL` no `.env` e se está apontando para o banco onde a versão foi indexada. O MCP usa o banco diretamente.
- **Falha de chave/cota:** confira `OPENAI_API_KEY` e faturamento da API OpenAI. Nunca envie a chave em logs, prints ou chats.
- **Servidor falha fora da raiz:** `dist/mcp/main.js` e `dotenv/config` dependem de diretório de trabalho compatível com a raiz do repositório. Para instalações em host com outro CWD, ajuste os caminhos no arquivo local de configuração do host.
