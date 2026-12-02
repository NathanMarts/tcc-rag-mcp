# Visão geral da arquitetura — V0

## Objetivo
Disponibilizar pesquisa semântica em PDFs públicos institucionais, com fontes verificáveis, por ferramentas MCP.

## Componentes
- **API NestJS (monólito modular):** upload, gestão de documentos, status, coordenação de módulos.
- **Armazenamento de PDFs:** filesystem persistente por chave lógica; upload e leitura usam adaptadores locais dos módulos Documents/Extraction. A abstração DocumentStorage para múltiplos provedores ainda não existe na V0.
- **BullMQ/Redis:** agenda processamento assíncrono.
- **Worker:** extrai texto por página, gera chunks recursivos multipágina rastreáveis com overlap configurável, solicita embeddings e persiste dados.
- **PostgreSQL + pgvector:** documentos, páginas, chunks, metadados e embeddings.
- **Retrieval:** vetoriza a consulta, executa busca por similaridade e retorna evidências com origem.
- **MCP Server:** expõe ferramentas de recuperação e leitura ao cliente/agente, delegando ao Retrieval.

## Fluxos
1. Upload → persistência do PDF e registro → job BullMQ → worker → extração → chunks → embeddings → indexação → READY.
2. Pergunta ao agente → ferramenta MCP → Retrieval → pgvector → trechos/documentos/páginas → agente confere fontes e responde.

## Diagrama de contêineres (rascunho)
```mermaid
flowchart TD
  U[Usuário] --> API[API NestJS]
  API --> FS[(Filesystem persistente)]
  API --> Q[BullMQ / Redis]
  Q --> W[Worker de processamento]
  W --> FS
  W --> DB[(PostgreSQL + pgvector)]
  W --> EMB[OpenAI Embeddings]
  AG[Agente MCP] <--> MCP[MCP Server]
  MCP --> RET[Retrieval]
  RET --> EMB
  RET --> DB
```

## Estado e limites da V0
- **Chunking atual:** Recursive Character Chunking com 500 caracteres de limite e overlap desejado de 100; `ChunkSpan` registra offsets UTF-16 reversíveis. Contrato injetável permite substituir a implementação sem ampliar a V0.
- **Ranking atual:** pgvector/cosseno, separado do serviço que valida proveniência e monta as referências; apenas uma estratégia está implementada.
- **MCP:** transporte stdio e ferramentas `list_active_documents`, `search_documents` e `get_page`. Leitura por `get_page` restrita ao acervo publicado, com referências a extrações ativas.
- **Validação:** benchmark exploratório real de 26 perguntas e testes com agente; sem obrigação de implementar busca híbrida ou novo chunking.
- **Pendências:** aperfeiçoar teste de perguntas sem resposta/ambíguas, revisar manualmente extração de tabelas e documentar limitações.
- **Operação:** coleta automática do portal, autenticação e controles de custo de produção ficam fora do escopo obrigatório; nunca expor o protótipo local publicamente.

Consulte [ADRs](../adr/README.md) e [backlog](../backlog.md).
