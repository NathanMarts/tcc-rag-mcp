# Monografia — TCC RAG + MCP

Material de trabalho da monografia sobre recuperação documental de PDFs institucionais da UFRRJ com busca semântica e integração por MCP.

**Situação:** rascunhos em elaboração, sujeitos a revisão de linguagem, referências bibliográficas, aderência ao código e orientação do professor. Este diretório não substitui o código-fonte, as ADRs nem a documentação técnica existente.

## Capítulo 3 — Proposta da Solução

- [3.1 — Problema e Visão Geral da Solução](capitulo-03/3.1-problema-visao-geral.md)
- [3.2 — Proposta e Arquitetura](capitulo-03/3.2-proposta-arquitetura.md)
- [3.2.2 — Decisões Arquiteturais](capitulo-03/3.2.2-decisoes-arquiteturais.md)
- [3.2.3 — Visão Arquitetural](capitulo-03/3.2.3-visao-arquitetural.md)

As seções 3.3 (requisitos), 3.4 (atores e casos de uso), 3.5 (fluxos), 3.6 (modelo de dados) e 3.7 (estratégia de validação) estão planejadas, mas ainda não foram redigidas.

## Diagramas C4

Fontes editáveis para abrir em [diagrams.net](https://app.diagrams.net):

- [Nível 1 — Contexto](diagramas/c4-contexto.drawio)
- [Nível 2 — Contêineres](diagramas/c4-conteineres.drawio)
- [Nível 3 — Componentes do worker](diagramas/c4-componentes-worker.drawio)

As figuras são rascunhos e devem ser revisadas quanto à notação, aos limites entre contêineres e à legibilidade antes de integrar a versão final da monografia. Exportar SVG a partir dos arquivos draw.io para inserção no texto.

## Fontes técnicas da proposta

- [Visão arquitetural](../architecture/overview.md)
- [Modelo de dados](../architecture/data-model.md)
- [Ferramentas MCP](../architecture/mcp-tools.md)
- [Busca semântica](../architecture/semantic-search.md)
- [Publicação de versões](../architecture/active-processing-run.md)
- [Registros de decisão arquitetural](../adr/README.md)
- [Avaliação exploratória](../../evaluation/README-real-benchmark.md)

**Atenção:** código e documentação técnica descrevem a implementação V0. A monografia deve distinguir projeto proposto, implementação efetiva, validações executadas e limitações; referências científicas serão incorporadas na revisão de escrita.
