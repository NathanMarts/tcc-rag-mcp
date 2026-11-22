# TCC-32 — Publicação explícita da versão ativa

## Decisão

O campo `Document.activeProcessingRunId` já existia no schema e na migration original. Esta etapa implementa a operação administrativa de **publicar** uma versão de processamento para um documento, sem alterar o pipeline de ingestão ou indexação.

Uma `ProcessingRun` elegível deve:

- Pertencer ao documento da URL, por meio da sua `ExtractionRun`.
- Ter `status = READY` e sua extração também estar `READY`.
- Possuir ao menos um chunk.
- Ter um `ChunkEmbedding` para **cada** chunk da execução, usando a identidade completa do modelo V0: OpenAI `text-embedding-3-small`, 1536 dimensões e configuração `configHash` específica.

A conferência e a atualização do ponteiro são feitas na **mesma transação PostgreSQL**, bloqueando a linha do documento com `SELECT ... FOR UPDATE`. Publicações concorrentes no mesmo documento são serializadas. Falhas de validação não alteram o ponteiro ativo. Histórico e versões antigas permanecem no banco; reprocessar ou gerar embeddings nunca publica automaticamente.

Para a V0, a versão ativa é uma propriedade administrativa do **documento**, não da pergunta. A busca global sem `processingRunId` será implementada em TCC-33/34; esta entrega **não altera** o schema MCP atual.

## API REST local

A API NestJS escuta `127.0.0.1:3000` por padrão. Ativações e desativações ficam desabilitadas por padrão. Configure no `.env` local:

```dotenv
DOCUMENT_ACTIVATION_ENABLED=true
```

Reinicie a API para aplicar a configuração. A variável só controla mutações administrativas; o GET de consulta continua disponível. **Não exponha estas rotas em rede pública sem autenticação, autorização e auditoria.** O opt-in e o bind em loopback protegem a demonstração local, mas não substituem essas medidas.

### Consultar o ponteiro ativo (sem custo de embedding)

```powershell
Invoke-RestMethod "http://127.0.0.1:3000/documents/<DOCUMENT_ID>/active-processing-run"
```

Resposta quando ainda não há versão publicada:

```json
{"documentId":"<DOCUMENT_ID>","activeProcessingRunId":null}
```

### Publicar versão já indexada

```powershell
$body = @{ processingRunId = "<PROCESSING_RUN_ID>" } | ConvertTo-Json
Invoke-RestMethod -Method Put -ContentType "application/json" -Body $body `
  -Uri "http://127.0.0.1:3000/documents/<DOCUMENT_ID>/active-processing-run"
```

Resposta: `documentId`, `activeProcessingRunId`, `chunkCount` e `indexed: true`. Se uma versão não estiver completamente indexada, retorna conflito HTTP 409. Documento/run inexistentes retornam 404, UUID inválido 400 e gravação sem opt-in retorna 503.

### Desativar sem apagar históricos

```powershell
Invoke-RestMethod -Method Delete `
  -Uri "http://127.0.0.1:3000/documents/<DOCUMENT_ID>/active-processing-run"
```

Para voltar a uma versão anterior, repita `PUT` com um `processingRunId` antigo **que continue READY e indexado**. Desativar não remove chunks ou PDFs.

## Verificação com os dados do laboratório

Para o PDF sintético já indexado no desenvolvimento, os identificadores conhecidos no histórico dos testes são:

- `documentId`: `ff456914-e1dd-4b3f-b847-3121d0c7a6c6`
- `processingRunId`: `57552be5-2817-4089-b2ac-45009e45f398`
- 12 chunks e 12 embeddings completos no modelo V0.

Esses dados existem **somente no banco local** que foi utilizado no teste; não são sementes instaladas pela aplicação. Não precisamos gerar novos embeddings para ativá-los.

## Testes

- Unitários: validação de IDs, documento/run ausentes, vínculo ao documento, estados, contagem, modelo, ponteiro, opt-in e desativação.
- Integração PostgreSQL + pgvector: publicação completa, ausência de ativação automática, prevenção de troca por versão incompleta, troca/rollback de versão, rejeição de run estrangeira e índice parcial/incompatível.

Nenhum teste de ativação chama a API OpenAI.
