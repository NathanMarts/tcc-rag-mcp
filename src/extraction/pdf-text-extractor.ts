import { Injectable } from "@nestjs/common";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { getDocument, version as pdfJsVersion } from "pdfjs-dist/legacy/build/pdf.mjs";

export const PDF_EXTRACTOR_NAME = "pdfjs-dist";
export const PDF_EXTRACTOR_VERSION = pdfJsVersion;
export interface ExtractedPage { number: number; content: string; }

@Injectable()
export class PdfTextExtractor {
  async extract(storageKey: string): Promise<ExtractedPage[]> {
    const root = resolve(process.env.DOCUMENT_STORAGE_PATH ?? "./storage");
    const filename = resolve(root, storageKey);
    if (!filename.startsWith(root + sep)) throw new Error("Chave de armazenamento inválida.");
    const bytes = await readFile(filename);
    const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });

    try {
      const pdf = await task.promise;
      if (pdf.numPages < 1 || pdf.numPages > 500) {
        throw new Error("PDF deve possuir entre 1 e 500 páginas nesta versão.");
      }

      const pages: ExtractedPage[] = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        const text = await page.getTextContent();
        // Texto de origem por página, sem OCR. Aproxima a ordem de leitura do PDF.
        // A política final de normalização e offsets será definida com ChunkSpan.
        let content = "";
        for (const item of text.items) {
          if (!("str" in item)) continue;
          content += item.str;
          content += item.hasEOL ? "\n" : " ";
        }
        pages.push({ number, content: content.trim() });
        page.cleanup();
      }
      return pages;
    } finally {
      await task.destroy();
    }
  }
}
