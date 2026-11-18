# Visão geral da arquitetura — V0

## Objetivo
Disponibilizar pesquisa semântica em PDFs públicos institucionais, com fontes verificáveis, por ferramentas MCP.

## Componentes
- **API NestJS (monólito modular):** upload, gestão de documentos, status, coordenação de módulos.
- **DocumentStorage:** salva e recupera PDFs originais em filesystem persistente.
- **BullMQ/Redis:** agenda processamento assíncrono.
- **Worker:** extrai texto por página, gera chunks recursivos multipágina rastreáveis com overlap configurável, solicita embeddings e persiste dados.
- **PostgreSQL + pgvector:** documentos, páginas, chunks, metadados e embeddings.
- **Retrieval:** vetoriza a consulta, executa busca por similaridade e retorna evidências com origem.
- **MCP Server:** expõe ferramentas de recuperação e leitura ao cliente/agente, delegando ao Retrieval.

## Fluxos
1. Upload → persistência do PDF e registro → job BullMQ → worker → extração → chunks → embeddings → indexação → READY.
2. Pergunta ao agente → ferramenta MCP → Retrieval → pgvector → fragments/documentos/páginas → agente confere fontes e responde.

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

## Limites e questões abertas
- Recursive Chunking com overlap configurável aprovado na ADR-007; tamanho, sobreposição numérica e tokenizer ainda não definidos.
- Modelo físico detalhado de offsets de texto pendente.
- Transporte e conjunto final de ferramentas MCP pendentes.
- Fila existe na V0; coleta automática do portal fica para evolução.
- Documentos públicos não dispensam validação de autorização e origem.

Consulte [ADRs](../adr/README.md) e [backlog](../backlog.md).
