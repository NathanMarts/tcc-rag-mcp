# ADR-006 — Modelo e abstração de embeddings
- Status: Accepted
- Data da decisão: 17/11/2026

## Contexto
O sistema precisa vetorizar textos de documentos e consultas. O prazo da V0 favorece uma integração inicial simples, mas o TCC pode comparar modelos posteriormente.

## Decisão
Utilizar `text-embedding-3-small` pela API OpenAI na V0, com dimensão padrão 1536, através de interface `EmbeddingProvider`. Expor operações para vetorização de documentos em lote e de consultas. Registrar modelo, dimensões e configuração de cada índice; manter credenciais fora do repositório.

## Alternativas
Modelos locais multilíngues (por exemplo, Qwen3 Embedding e BGE-M3) foram considerados para controle e reprodutibilidade, mas adicionam requisitos de execução à V0.

## Consequências
Dependência de serviço externo, custos por volume, tratamento de rate limits/erros e cuidados com dados enviados à API. Apenas documentos públicos e autorizados serão processados no escopo inicial. Trocar de modelo exige gerar novos embeddings dos documentos e das consultas: vetores de modelos distintos não devem ser comparados diretamente.

## Evolução
Adicionar provedores locais e comparar qualidade em português, tempo, custo e reprodutibilidade com corpus e avaliação controlados.
