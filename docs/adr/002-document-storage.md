# ADR-002 — Armazenamento dos PDFs originais
- Status: Accepted
- Data da decisão: 17/11/2026

## Contexto
PDFs originais precisam ser preservados para conferência, citação e reprocessamento. Dados de consulta (metadados, páginas, chunks e vetores) ficam no PostgreSQL.

## Decisão
Na V0, guardar PDFs em filesystem com volume persistente, acessados exclusivamente por abstração `DocumentStorage`. Armazenar no banco uma chave lógica, nunca caminho absoluto dependente da máquina. Validar o PDF, calcular SHA-256 e registrar a origem pública.

## Alternativas
- PostgreSQL BYTEA: persistência centralizada, mas aumenta o volume do banco e de seus backups.
- Object Storage (S3/compatível): bom para múltiplos workers e implantação distribuída, mas introduz infraestrutura e custos adicionais.

## Consequências e riscos
Backups precisam abranger banco e arquivos. Upload e persistência de metadados não são uma transação única; implementar estados, limpeza de órfãos e recuperação de falhas. Restringir leitura dos arquivos aos métodos autorizados da aplicação.

## Evolução
Permitir implementação S3 sem alterar a lógica de negócio. Uma migração exige copiar objetos e reconciliar as chaves.
