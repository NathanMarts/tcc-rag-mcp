# ADR-003 — Chunks multipágina e rastreabilidade
- Status: Accepted
- Data da decisão: 17/11/2026

## Contexto
Assuntos podem atravessar limites de páginas. Forçar chunks a terminar em cada página pode perder continuidade contextual.

## Decisão
Manter entidades `Document` e `Page` e permitir que `Chunk` contenha texto de uma ou mais páginas do mesmo documento. Cada chunk deve registrar documento, índice de ordenação, página inicial/final e informações de posição suficientes para reconstruir sua origem. Preservar a numeração das páginas originais do PDF.

## Alternativas
- Chunks sempre restritos a uma página: citação simples, mas fronteiras artificiais.
- Texto contínuo sem referência às páginas: implementação simples, porém rastreabilidade insuficiente.

## Consequências
Será necessário mapear trechos de chunks para as páginas de origem e testar casos que cruzam limites. O algoritmo de divisão, tamanho e overlap não são decididos por esta ADR.

## Verificação
Um resultado de busca deve permitir localizar no PDF original a passagem que originou o chunk.
