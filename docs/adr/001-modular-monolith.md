# ADR-001 — Monólito modular
- Status: Accepted
- Data da decisão: 17/11/2026

## Contexto
A V0 deve demonstrar ingestão de PDFs, processamento, embeddings, recuperação e ferramentas MCP até 31/12/2026. Microsserviços elevariam a complexidade operacional.

## Decisão
Adotar NestJS em um monólito modular. Responsabilidades previstas: Documents, Ingestion, Processing, Indexing, Retrieval e MCP. A lógica de domínio e de recuperação não deve depender do transporte (REST ou MCP). O worker BullMQ pode ser executado em processo separado, permanecendo no mesmo projeto e compartilhando interfaces internas.

## Alternativas
- Microsserviços: isolamento e escala independentes, mas maior esforço em infraestrutura e comunicação.
- Monólito sem limites explícitos: mais simples inicialmente, mas maior risco de acoplamento.

## Consequências
Deploy e testes iniciais simplificados; compartilhamento do ciclo de implantação e necessidade de preservar limites entre módulos.

## Revisão
Reavaliar quando isolamento, escala ou implantação independente se tornarem necessidades concretas.
