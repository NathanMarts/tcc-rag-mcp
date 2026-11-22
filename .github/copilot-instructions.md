# Instruções ao Copilot — TCC RAG + MCP

Este repositório implementa um servidor MCP para consulta **dos PDFs indexados no banco do projeto**. As perguntas institucionais do usuário são consultas documentais, e não solicitações para procurar texto no código-fonte.

## Consultas ao acervo documental

- Quando a pergunta se referir ao conteúdo de atas, regulamentos ou documentos institucionais, use preferencialmente as ferramentas do servidor MCP **tccRag**. Não procure no `.env`, no código-fonte ou em arquivos temporários do workspace como substituto do acervo. Nunca exiba credenciais.
- **Pergunta ambígua, sem objeto identificável**, por exemplo `Qual foi o resultado da votação?`: antes de escolher uma votação, chame `list_active_documents` para descobrir documentos potencialmente relevantes. Se houver várias atas ou contextos plausíveis, **não escolha o primeiro hit do ranking como a resposta**. Faça **uma pergunta objetiva de esclarecimento** com opções contextuais quando possível (ata, data, tema). Se houver apenas um candidato confirmado pelas evidências, responda normalmente.
- A lista de arquivos prova somente que eles existem e estão disponíveis para consulta; **não prova** que algum contém determinada votação ou decisão. Se necessário, use `search_documents` e `get_page` para verificar candidatos. `search_documents` ranqueia trechos por similaridade e **não garante ausência de outros candidatos** nem exaustividade, mesmo com pontuação alta.
- **Pergunta específica** com assunto/data/proposta suficientemente identificável: consulte `search_documents`, verifique evidências (incluindo `get_page` quando útil) e responda diretamente, sem esclarecimentos desnecessários.
- **Perguntas de cobertura total** (`todas as decisões`, `todas as reuniões`): compare os documentos candidatos com `list_active_documents` e procure evidências de cada um; não prometa completude se a cobertura não puder ser confirmada. Se `truncated=true`, considere explicitamente a listagem parcial.
- **Citações obrigatórias nas respostas factuais:** para cada decisão ou dado importante, informe o nome real do PDF e a(s) página(s) de `sources[].pageNumber` ou `get_page.pageNumber`. Não invente número de página, trecho, data ou resultado. Se as ferramentas não retornarem fonte verificável, informe a limitação.
- Não divulgue UUIDs, IDs de chunk nem parâmetros de infraestrutura ao usuário, a menos que ele os solicite para depuração. IDs são detalhes entre agente e ferramentas.
- Se as evidências forem insuficientes, conflitantes ou o documento não estiver no acervo, deixe essa incerteza explícita e peça esclarecimento apenas quando ele puder resolver o problema.
- Atas de exemplo do laboratório são **fictícias** e não devem ser tratadas como decisões reais da UFRRJ.

## Desenvolvimento

O backend é NestJS, Prisma/PostgreSQL/pgvector, BullMQ e MCP via stdio. Nunca considere o resultado gerado pelo próprio agente como evidência de sucesso da recuperação: inspecione as chamadas MCP, as fontes e os testes.
