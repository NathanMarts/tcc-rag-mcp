import {
  BadRequestException, Controller, Get, Param, ParseUUIDPipe, Post,
  ServiceUnavailableException, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { DocumentsService } from "./documents.service.js";
import { ExtractionService } from "../extraction/extraction.service.js";

interface UploadedPdf {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

@Controller("documents")
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly extraction: ExtractionService,
  ) {}

  private ensureAutomaticAllowed() {
    if (process.env.AUTO_PIPELINE_ON_UPLOAD !== "true") {
      throw new ServiceUnavailableException("Processamento automático desabilitado neste ambiente.");
    }
    if (process.env.EMBEDDING_JOBS_ENABLED !== "true") {
      throw new ServiceUnavailableException(
        "Processamento automático exige EMBEDDING_JOBS_ENABLED=true para autorizar o custo dos embeddings.",
      );
    }
  }

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 15 * 1024 * 1024, files: 1 } }))
  async upload(@UploadedFile() file?: UploadedPdf) {
    if (!file) {
      throw new BadRequestException("Envie um arquivo PDF no campo 'file'.");
    }
    const automatic = process.env.AUTO_PIPELINE_ON_UPLOAD === "true";
    if (automatic) this.ensureAutomaticAllowed(); // validate before saving PDF
    const document = await this.documentsService.createFromUpload(file);
    if (!automatic) return document;
    const processing = await this.extraction.enqueue(document.id, { automatic: true });
    return { ...document, processing };
  }

  /** Run the same pipeline on documents uploaded before automatic mode existed. */
  @Post(":documentId/auto-process")
  autoProcess(@Param("documentId", new ParseUUIDPipe()) documentId: string) {
    this.ensureAutomaticAllowed();
    return this.extraction.enqueue(documentId, { automatic: true });
  }

  @Get()
  async list() {
    return this.documentsService.list();
  }
}
