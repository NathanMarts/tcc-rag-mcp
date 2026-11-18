# ADR-004 — Processamento assíncrono de PDFs
- Status: Accepted
- Data da decisão: 17/11/2026

## Contexto
Extração, fragmentação, chamadas de embeddings e indexação podem ser lentas. A futura coleta automática poderá gerar vários documentos.

## Decisão
Usar BullMQ + Redis desde a V0. A API recebe e registra o documento, grava o PDF original e enfileira uma tarefa; um worker processa o documento e atualiza seu status. O projeto continua um monólito modular, embora a execução do worker possa ocorrer em processo separado.

## Fluxo e estados propostos
`UPLOADED → QUEUED → PROCESSING → READY`, com `FAILED` após falha não recuperada. Estados e transições devem ser validados na implementação. Indexação deve ser idempotente por documento e versão de processamento.

## Alternativas
Processar dentro da requisição HTTP: menos infraestrutura, mas risco de timeouts e baixa resiliência a picos.

## Consequências
Manter Redis, filas e worker; configurar retentativas limitadas, backoff, logs, status, recuperação de jobs falhos e tratamento de duplicidade. Não assumir exatamente uma execução por job; proteger gravações contra reexecução.

## Aceite
Upload retorna identificação e status; worker conclui processamento sem bloquear a requisição; falhas são observáveis e reprocessáveis.
