import {
  BadRequestException, Controller, Get, Header, Param, ParseUUIDPipe, Query,
  ServiceUnavailableException, StreamableFile,
} from "@nestjs/common";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { BackofficeService } from "./backoffice.service.js";

const FRONTEND_ROOT = resolve(process.cwd(), "apps/backoffice/dist");
const VALID_ASSET = /^[A-Za-z0-9_-]+\.(?:js|css|svg|png)$/;

@Controller("backoffice")
export class BackofficeController {
  constructor(private readonly backoffice: BackofficeService) {}

  private ensureEnabled(): void {
    if (process.env.BACKOFFICE_ENABLED !== "true") {
      throw new ServiceUnavailableException(
        "Backoffice local desabilitado. Configure BACKOFFICE_ENABLED=true no .env e reinicie a API.",
      );
    }
  }

  @Get()
  @Header("Cache-Control", "no-store")
  @Header("Content-Type", "text/html; charset=utf-8")
  async page(): Promise<string> {
    this.ensureEnabled();
    try {
      return await readFile(resolve(FRONTEND_ROOT, "index.html"), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      // Keep the original standalone panel usable before the React frontend is built.
      return readFile(resolve(process.cwd(), "public/backoffice.html"), "utf8");
    }
  }

  @Get("assets/:filename")
  @Header("Cache-Control", "public, max-age=3600")
  async asset(@Param("filename") filename: string): Promise<StreamableFile> {
    this.ensureEnabled();
    if (!VALID_ASSET.test(filename)) {
      throw new BadRequestException("Nome de asset inválido.");
    }
    const bytes = await readFile(resolve(FRONTEND_ROOT, "assets", filename));
    const ext = extname(filename);
    const mime = ext === ".js" ? "text/javascript; charset=utf-8" :
      ext === ".css" ? "text/css; charset=utf-8" :
      ext === ".png" ? "image/png" : "image/svg+xml";
    return new StreamableFile(bytes, { type: mime });
  }

  @Get("api/overview")
  @Header("Cache-Control", "no-store")
  overview() {
    this.ensureEnabled();
    return this.backoffice.overview();
  }

  private parsePage(raw?: string): number {
    if (raw === undefined) return 1;
    if (!/^[1-9]\d*$/.test(raw)) throw new BadRequestException("page deve ser inteiro positivo.");
    const page = Number(raw);
    if (!Number.isSafeInteger(page) || page > 10000) {
      throw new BadRequestException("page fora do intervalo permitido (1 a 10000).");
    }
    return page;
  }

  @Get("api/documents/:documentId")
  documentDetails(@Param("documentId", new ParseUUIDPipe()) documentId: string) {
    this.ensureEnabled();
    return this.backoffice.documentDetails(documentId);
  }

  @Get("api/documents/:documentId/pages")
  documentPages(
    @Param("documentId", new ParseUUIDPipe()) documentId: string,
    @Query("extractionRunId", new ParseUUIDPipe()) extractionRunId: string,
    @Query("page") page?: string,
  ) {
    this.ensureEnabled();
    return this.backoffice.documentPages(documentId, extractionRunId, this.parsePage(page));
  }

  @Get("api/documents/:documentId/chunks")
  documentChunks(
    @Param("documentId", new ParseUUIDPipe()) documentId: string,
    @Query("processingRunId", new ParseUUIDPipe()) processingRunId: string,
    @Query("page") page?: string,
  ) {
    this.ensureEnabled();
    return this.backoffice.documentChunks(documentId, processingRunId, this.parsePage(page));
  }

}
