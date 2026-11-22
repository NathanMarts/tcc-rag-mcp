/**
 * Inspect the five downloaded real PDFs using the SAME PdfTextExtractor as
 * the ingest worker. No HTTP server, Redis, DB, OCR or paid API is required.
 *
 * Run: npm run corpus:inspect
 */
import "reflect-metadata";
import "dotenv/config";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PdfTextExtractor } from "../extraction/pdf-text-extractor.js";

interface DocumentEntry {
  id: string;
  filename: string;
  expectedPages?: number;
}

interface DownloadRecord {
  filename: string;
  sha256: string;
  pages: number;
}

interface DownloadReceipt {
  documents: DownloadRecord[];
  failed?: unknown[];
}

interface CorpusManifest {
  version: string;
  documents: DocumentEntry[];
}

const manifestPath = resolve("evaluation/corpus-ufrrj-manifest.json");
const corpusDir = resolve("storage/corpus-real");
const receiptPath = join(corpusDir, "download-receipt.json");
const outputPath = resolve(".test-results/real-corpus-inspection.json");

function summarizePage(content: string, number: number) {
  const normalized = content.replace(/\s+/g, " ").trim();
  const nonWhitespaceChars = normalized.replace(/\s/g, "").length;
  const words = normalized ? normalized.split(/\s+/).length : 0;
  const warnings: string[] = [];
  if (nonWhitespaceChars === 0) warnings.push("EMPTY_TEXT_LAYER");
  else if (nonWhitespaceChars < 80) warnings.push("VERY_SHORT_TEXT");
  const replacementChars = (normalized.match(/\uFFFD/g) ?? []).length;
  if (replacementChars > 0) warnings.push("REPLACEMENT_CHARACTERS");
  return {
    pageNumber: number,
    textCharacters: content.length,
    nonWhitespaceChars,
    wordCount: words,
    replacementChars,
    warnings,
    excerpt: normalized.slice(0, 220),
  };
}

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    throw new Error("Execute sem argumentos: npm run corpus:inspect");
  }

  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as CorpusManifest;
  const receipt = JSON.parse(await readFile(receiptPath, "utf8")) as DownloadReceipt;
  if (!Array.isArray(manifest.documents) || manifest.documents.length === 0
      || !Array.isArray(receipt.documents) || (receipt.failed?.length ?? 0) > 0) {
    throw new Error("Manifesto ou comprovante incompleto. Execute npm run corpus:download novamente.");
  }

  if (manifest.documents.length !== receipt.documents.length) {
    throw new Error("O comprovante não cobre todos os PDFs do manifesto. Execute npm run corpus:download.");
  }

  // The worker's extractor uses DOCUMENT_STORAGE_PATH. The downloader always
  // writes to ./storage, so make its root explicit for this diagnostic process.
  process.env.DOCUMENT_STORAGE_PATH = resolve("storage");
  const extractor = new PdfTextExtractor();
  const byFilename = new Map(receipt.documents.map((record) => [record.filename, record]));
  const results = [];
  for (const entry of manifest.documents) {
    if (!/^[a-z0-9][a-z0-9_-]*\.pdf$/i.test(entry.filename)) {
      throw new Error(`Nome inseguro no manifesto: ${entry.filename}`);
    }
    const receiptEntry = byFilename.get(entry.filename);
    if (!receiptEntry) throw new Error(`PDF ausente do comprovante: ${entry.filename}`);

    const data = await readFile(join(corpusDir, entry.filename));
    const checksum = createHash("sha256").update(data).digest("hex");
    if (checksum !== receiptEntry.sha256) {
      throw new Error(`Checksum do PDF alterado após o download: ${entry.filename}`);
    }

    const extracted = await extractor.extract(`corpus-real/${entry.filename}`);
    if (extracted.length !== receiptEntry.pages
      || (entry.expectedPages !== undefined && extracted.length !== entry.expectedPages)) {
      throw new Error(`Extração não corresponde ao número de páginas esperado: ${entry.filename}`);
    }

    const pages = extracted.map((page) => summarizePage(page.content, page.number));
    const totalChars = pages.reduce((sum, page) => sum + page.textCharacters, 0);
    const problematic = pages.filter((page) => page.warnings.length > 0)
      .map((page) => ({ page: page.pageNumber, warnings: page.warnings }));
    results.push({
      id: entry.id,
      filename: entry.filename,
      sha256: checksum,
      pageCount: pages.length,
      textCharacters: totalChars,
      warningPages: problematic,
      pages,
    });

    console.log(`${entry.filename} | ${pages.length} páginas | ${totalChars} caracteres de texto | ${problematic.length} página(s) com alerta`);
    for (const page of problematic.slice(0, 12)) {
      console.warn(`  página ${page.page}: ${page.warnings.join(", ")}`);
    }
    if (problematic.length > 12) {
      console.warn(`  e mais ${problematic.length - 12} página(s) com alerta; veja o JSON`);
    }
  }

  const totalPages = results.reduce((sum, document) => sum + document.pageCount, 0);
  const alertCount = results.reduce((sum, document) => sum + document.warningPages.length, 0);
  const report = {
    inspectedAt: new Date().toISOString(),
    extractor: "PdfTextExtractor (pdfjs-dist), sem OCR",
    manifestVersion: manifest.version,
    documentCount: results.length,
    totalPages,
    warningPageCount: alertCount,
    documents: results,
    caution: [
      "Texto presente não garante a ordem correta de leitura em tabelas, colunas ou artigos.",
      "Trechos de prévia são apenas diagnóstico; confira manualmente as páginas relevantes.",
      "Esta inspeção não indexa arquivos e não gera embeddings.",
    ],
  };

  await mkdir(resolve(".test-results"), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`\nInspeção concluída: ${results.length} PDFs, ${totalPages} páginas, ${alertCount} páginas com alerta.`);
  console.log(`Relatório: ${outputPath}`);
  console.log("Nenhuma chamada à OpenAI; nenhum documento foi indexado.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
