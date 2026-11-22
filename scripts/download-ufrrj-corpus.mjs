/**
 * Download a small, curated set of PUBLIC UFRRJ PDFs for the TCC laboratory.
 * No scraping, authentication, API calls to OpenAI, database writes or indexing.
 *
 * Usage: npm run corpus:download
 *        npm run corpus:download -- --force
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PDFDocument } from "pdf-lib";

const ROOT = process.cwd();
const INPUT = resolve(ROOT, "evaluation/corpus-ufrrj-manifest.json");
const DEST = resolve(ROOT, "storage/corpus-real");
const RECEIPT = join(DEST, "download-receipt.json");
const MAX_BYTES = 15 * 1024 * 1024; // Same per-file limit as POST /documents.
const force = process.argv.slice(2).includes("--force");

function checkUrl(input) {
  const url = new URL(input);
  if (url.protocol !== "https:"
    || !(url.hostname === "ufrrj.br" || url.hostname.endsWith(".ufrrj.br"))) {
    throw new Error("A origem do PDF deve ser um domínio HTTPS oficial ufrrj.br.");
  }
  return url;
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function validatePdf(bytes, expectedPages) {
  if (bytes.byteLength < 100 || bytes.byteLength > MAX_BYTES
    || !bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    throw new Error("Resposta não é um PDF válido ou excede 15 MB.");
  }
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = pdf.getPageCount();
  if (pages < 1 || (expectedPages !== undefined && pages !== expectedPages)) {
    throw new Error(`Quantidade inesperada de páginas: ${pages}, esperado ${expectedPages}.`);
  }
  return pages;
}

async function fetchPdf(sourceUrl) {
  checkUrl(sourceUrl);
  const response = await fetch(sourceUrl, {
    signal: AbortSignal.timeout(60_000),
    redirect: "follow",
    headers: { "User-Agent": "TCC-UFRRJ-public-corpus/1.0 (research; official URLs)" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} ao obter o documento.`);
  checkUrl(response.url);
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BYTES) throw new Error("PDF maior que o limite de upload (15 MB).");
  if (!response.body) throw new Error("Resposta sem corpo.");
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) {
      await response.body.cancel().catch(() => {});
      throw new Error("PDF maior que o limite de upload (15 MB).");
    }
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks, size);
}

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--force")) {
    throw new Error("Parâmetros aceitos: nenhum, ou --force.");
  }
  const manifest = JSON.parse(await readFile(INPUT, "utf8"));
  if (!Array.isArray(manifest.documents) || manifest.documents.length === 0) {
    throw new Error("Manifesto de documentos vazio ou inválido.");
  }
  await mkdir(DEST, { recursive: true });
  const names = new Set();
  const results = [];
  for (const [index, doc] of manifest.documents.entries()) {
    if (!/^[a-z0-9][a-z0-9_-]*\.pdf$/i.test(doc.filename)
      || names.has(doc.filename)) {
      throw new Error(`Nome de arquivo inseguro ou duplicado: ${doc.filename}.`);
    }
    names.add(doc.filename);
    checkUrl(doc.sourceUrl);
    const file = join(DEST, doc.filename);
    let bytes;
    let action = "baixado";
    try {
      if (force) throw new Error("Force download");
      await stat(file);
      bytes = await readFile(file);
      action = "já existente";
    } catch {
      bytes = await fetchPdf(doc.sourceUrl);
    }
    let pages;
    try {
      pages = await validatePdf(bytes, doc.expectedPages);
    } catch (error) {
      if (action === "já existente") {
        throw new Error(`PDF existente inválido: ${doc.filename}. Rode com --force para atualizar. ${String(error)}`);
      }
      throw error;
    }
    if (action === "baixado") {
      const temp = join(DEST, `.${doc.filename}.partial`);
      await writeFile(temp, bytes);
      try {
        if (force) await rm(file, { force: true });
        await rename(temp, file);
      } catch (error) {
        await rm(temp, { force: true });
        throw error;
      }
    }
    results.push({
      id: doc.id, title: doc.title, filename: doc.filename,
      sourceUrl: doc.sourceUrl, sourcePage: doc.sourcePage,
      pages, sizeBytes: bytes.byteLength, sha256: sha256(bytes),
    });
    console.log(`[${index + 1}/${manifest.documents.length}] ${action}: ${doc.filename} (${pages} pág., ${bytes.byteLength} bytes)`);
  }
  await writeFile(RECEIPT, JSON.stringify({
    generatedAt: new Date().toISOString(),
    collection: manifest.collection,
    documents: results,
  }, null, 2) + "\n");
  console.log(`\nCorpus local: ${DEST}`);
  console.log("Comprovante com SHA-256 e URLs originais: " + RECEIPT);
  console.log("Nenhuma chamada à API OpenAI foi realizada. PDFs NÃO foram indexados.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
