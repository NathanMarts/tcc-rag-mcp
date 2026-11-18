# ADR-007 — Chunking recursivo com overlap configurável

- **Status:** Accepted
- **Data da decisão:** 18/11/2026
- **Escopo:** V0 do TCC

## Contexto

O sistema de recuperação documental precisa dividir o texto extraído de PDFs institucionais da UFRRJ em unidades indexáveis por embeddings. Documentos podem conter atas, resoluções, títulos, artigos e conteúdo que atravessa páginas. A [ADR-003](003-cross-page-chunks.md) permite chunks multipágina, desde que a origem dos trechos continue rastreável.

A revisão exploratória em [chunking-literature-review.md](../research/chunking-literature-review.md) identificou estratégias fixas, recursivas, estruturais, semânticas e outras. A V0 deve escolher um método reproduzível e de implementação viável, sem afirmar superioridade científica antes da avaliação.

## Decisão

Adotar **Recursive Chunking**, preferindo limites textuais naturais (parágrafos, quebras de linha, frases/separadores) antes de efetuar cortes menores, **com overlap configurável**.

- O pipeline recebe páginas extraídas com metadados e constrói uma representação de texto contínua com mapeamento reversível para páginas.
- Os limites dos chunks **não são restritos** a limites de páginas, conforme ADR-003.
- Cada chunk preserva documento de origem, ordem, conteúdo e referências às páginas e às posições originais que cobrem seu texto.
- Tamanho máximo e overlap devem ser parametrizáveis, com **unidades de medida declaradas** (tokens ou caracteres) e configurações versionadas junto ao processamento.
- A estratégia é acessada por um contrato de aplicação `ChunkingStrategy`; não vincular regras de domínio diretamente ao LangChain ou a uma biblioteca específica.
- Um reprocessamento com parâmetros ou versão de algoritmo diferentes não deve misturar resultados: associar chunks e embeddings à execução/versão de indexação.
- A implementação deve evitar chunks vazios, manter a ordem e cobrir todo o conteúdo extraído relevante, incluindo testes para fronteiras entre páginas.

**Não fixados nesta ADR:** valor de tamanho, overlap, biblioteca de divisão e tokenizer. Esses parâmetros serão escolhidos em testes iniciais, documentados e usados consistentemente na V0.

## Alternativas consideradas

| Alternativa | Considerações |
| --- | --- |
| Fixed-size | Simples e reprodutível; pode cortar unidades textuais abruptamente |
| Sentence/paragraph-based | Preserva limites, mas precisa de fallback para passagens extensas |
| Structure-aware | Promissora para artigos, títulos e resoluções; exige extração confiável da estrutura |
| Semantic | Pode encontrar fronteiras por tema; exige processamento adicional e não garante melhor recuperação |
| LLM/proposition-based | Pode produzir unidades contextualizadas, com custo e complexidade maiores |
| Hierarchical / late chunking | Técnicas relevantes para evolução, mas alteram também representação ou recuperação |

## Consequências

**Positivas**
- Implementação inicial relativamente simples e configurável.
- Melhor preservação de separadores textuais do que cortes fixos ingênuos.
- Permite comparar estratégias futuras sem substituir o pipeline inteiro.

**Riscos e limitações**
- PDF pode perder parágrafos/separadores na extração.
- Overlap aumenta volume indexado, armazenamento e custo de embeddings.
- A preferência por separadores não assegura que cada chunk seja semanticamente autocontido.
- O mapeamento entre texto normalizado e offsets de página deve ser mantido explicitamente, para não criar citações incorretas.

## Critérios de aceite

1. Processar um documento multipágina com parâmetros de chunking registrados.
2. Reconstruir o documento, as páginas e as posições originais de cada fragmento.
3. Garantir que um chunk possa atravessar o limite entre duas páginas sem perder a proveniência.
4. Testar diferentes tamanhos e sobreposições sem modificar código de domínio.
5. Prevenir mistura de chunks/embeddings provenientes de configurações diferentes.

## Evolução e avaliação

Depois da V0, comparar fixed-size, recursive, structure-aware e semantic em um corpus público controlado, com perguntas e evidências rotuladas. Avaliar, por exemplo, Recall@K, MRR, custo e rastreabilidade. A adoção do método recursivo na V0 **não representa conclusão sobre sua qualidade relativa**.
