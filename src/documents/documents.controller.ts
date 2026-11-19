import {
  BadRequestException,
  Controller,
  Get,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { DocumentsService } from "./documents.service.js";

interface UploadedPdf {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

@Controller("documents")
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 15 * 1024 * 1024, files: 1 } }))
  async upload(@UploadedFile() file?: UploadedPdf) {
    if (!file) {
      throw new BadRequestException("Envie um arquivo PDF no campo 'file'.");
    }
    return this.documentsService.createFromUpload(file);
  }

  @Get()
  async list() {
    return this.documentsService.list();
  }
}
