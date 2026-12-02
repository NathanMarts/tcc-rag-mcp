# Processamento automático após upload (laboratório local)

## Comportamento

Com a automação habilitada, um único `POST /documents` envia o PDF e enfileira a extração. Os workers avançam, sem intervenção manual, pelas etapas:

`PDF → extração por páginas → chunking (500 caracteres, overlap 100) → geração de embeddings V0 → publicação opcional da versão ativa`.

O upload responde imediatamente com os metadados do documento e `processing: {extractionRunId, documentId, status:"QUEUED"}`; a conclusão ocorre assincronamente pelo BullMQ.

**Proteções:**
- Por padrão, `AUTO_PIPELINE_ON_UPLOAD=false`; não é feita nenhuma chamada paga apenas por instalar o projeto.
- `AUTO_PIPELINE_ON_UPLOAD=true` exige `EMBEDDING_JOBS_ENABLED=true` (consentimento para custos OpenAI), antes do arquivo ser salvo. Configure também `OPENAI_API_KEY` no `.env` local.
- `AUTO_PUBLISH_DOCUMENTS=true` publica automaticamente a versão **somente depois de concluir todos os embeddings**. Mantenha `false` quando a publicação depender de revisão humana. O worker só aplica esse recurso a runs explicitamente marcadas `automaticPipeline`.
- Serviço HTTP é local (loopback); não exponha upload/processamento/admin em produção sem autenticação, autorização, limite de tamanho/custo e tratamento de falhas operacionais.

## Configurar para laboratório com publicação automática

No `.env` local:

```env
AUTO_PIPELINE_ON_UPLOAD=true
EMBEDDING_JOBS_ENABLED=true
AUTO_PUBLISH_DOCUMENTS=true
OPENAI_API_KEY=...sua chave já configurada...
```

Reinicie a API e o worker para que o novo código e as opções sejam carregados:

```powershell
docker compose up -d
npm run build
# terminal 1
npm run start
# terminal 2
npm run start:worker
```

Com as flags habilitadas, basta fazer o upload como antes:

```powershell
curl.exe -f -F "file=@C:\\caminho\\para\\ata.pdf;type=application/pdf" http://127.0.0.1:3000/documents
```

A resposta indica o `extractionRunId` que iniciou o fluxo.

## PDFs já enviados antes da automação

Não é preciso subir os arquivos novamente. Com API e worker ligados e as flags configuradas, execute uma vez a rota local:

```powershell
$documentId = "UUID_DO_SEU_DOCUMENTO"
$job = Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:3000/documents/$documentId/auto-process"
$job | Format-List documentId, extractionRunId, status
```

Substitua o UUID pelo ID de um documento já cadastrado. O endpoint cria uma nova extração automática sem exigir novo upload. Não repita desnecessariamente: reprocessar pode gerar novas chamadas pagas.

Para ver quais documentos já estão publicados:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:3000/documents/$documentId/active-processing-run"
```

A versão ativa é um ponteiro do banco. Quando `activeProcessingRunId` estiver preenchido, `search_documents` do MCP já pode pesquisar o documento. Se continuar nulo, consulte a extração pela rota `GET /documents/:documentId/extractions/:extractionRunId`, observe o log do worker e depois consulte o processamento/embeddings associados.

## Recuperação e limites da V0

- O fluxo utiliza os mesmos registros de `ExtractionRun`, `ProcessingRun`, `Chunk` e `ChunkEmbedding` usados pelos comandos manuais. A busca e os MCP tools não precisam mudar.
- A criação de uma versão automática de chunking é serializada por `ExtractionRun`, para não gerar duplicatas por repetição de job.
- Se a geração falhar, o documento não é publicado. O histórico permite inspecionar falhas e reprocesar.
- O backoffice React local acompanha documentos, progresso e inspeção de páginas/chunks. **Ainda não há orçamento por usuário, autenticação ou gestão de operação em produção.**
