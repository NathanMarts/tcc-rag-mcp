# Documentos — primeira entrega funcional

**Status:** implementado no repositório; execução local e testes ainda pendentes.

## Escopo

- `POST /documents`: upload de PDF via campo multipart `file`, limite de 15 MiB. Verificação preliminar da assinatura `%PDF-`.
- Arquiva PDF original em `DOCUMENT_STORAGE_PATH/documents/<uuid>.pdf`.
- Registra `Document` com SHA-256, nome original, título, chave lógica de armazenamento e tamanho.
- `GET /documents`: lista metadados sem retornar bytes nem `BigInt` bruto.
- Nenhuma extração/ProcessingRun/BullMQ começa automaticamente nesta etapa.

## Teste local no PowerShell

```powershell
git pull origin main
npm run build
npm run start
```

Em outro terminal:

```powershell
curl.exe -X POST http://127.0.0.1:3000/documents -F "file=@C:\caminho\para\arquivo.pdf"
curl.exe http://127.0.0.1:3000/documents
```

O PDF deve existir em `storage/documents` e o registro deve aparecer na resposta de GET.

## Observações e riscos conhecidos

- API ainda é **local/de desenvolvimento**, sem autenticação. Não expor na internet.
- Assinatura `%PDF-` não verifica a integridade completa do PDF nem executa antivírus; validação e parsing robustos entram na etapa de extração.
- Upload usa memória até 15 MiB; migrar para streaming se forem aceitos PDFs grandes.
- Arquivo e banco não participam da mesma transação; em erro do banco, o serviço tenta apagar o arquivo gravado. Falhas de sistema de arquivos devem ser observadas.
- Ainda não há deduplicação por SHA-256, download nem exclusão de documentos.
- Volume Docker para armazenamento do PDF deverá ser configurado quando o NestJS for executado em container; no momento roda no host.
- Os caminhos de armazenamento são gerados por UUID, não por nome fornecido pelo usuário.
