# ADR-002 — Armazenamento dos PDFs originais

- **Status:** Accepted (implementação V0 revisada em 02/12/2026)
- **Decisão original:** 17/11/2026

## Contexto

O sistema precisa preservar PDFs para conferência, rastreabilidade e reprocessamento. Os metadados e textos extraídos ficam no PostgreSQL; os bytes do PDF não devem ocupar o banco na V0.

## Decisão aplicada na V0

- Guardar os arquivos em filesystem persistente definido por `DOCUMENT_STORAGE_PATH` (padrão `./storage`).
- Persistir no banco uma **chave lógica** `storageKey` (por exemplo, `documents/<uuid>.pdf`), e não o caminho absoluto da máquina.
- No upload, validar a assinatura inicial do PDF, calcular SHA-256 e inserir metadados; apagar o arquivo salvo se a criação do registro falhar.
- No processamento, o leitor `PdfTextExtractor` resolve o `storageKey` sob o diretório configurado e impede caminhos fora da raiz.

**Nota de implementação:** a ADR inicial previa uma abstração `DocumentStorage` de armazenamento intercambiável. A implementação atual usa operações de filesystem diretamente em `DocumentsService` e `PdfTextExtractor`; **esse contrato genérico ainda não existe**. Não criar uma interface sem necessidade imediata apenas para antecipar múltiplos provedores.

## Alternativas

- PostgreSQL `BYTEA`: backups mais centralizados, porém com aumento de volume do banco.
- Armazenamento de objetos (S3 compatível): útil se API e workers forem distribuídos, mas acrescenta infraestrutura e sincronização.

## Consequências

O arquivo e a linha do banco não formam uma transação atômica distribuída; persistência, limpeza de órfãos e backups devem considerar ambos. API e worker precisam compartilhar o mesmo volume ou caminho na V0.

A abstração de storage é uma **evolução opcional**, justificável quando surgir um segundo provedor ou necessidade concreta de testes/substituição. Essa escolha mantém o projeto enxuto e documenta a diferença entre a intenção original e o código real.
