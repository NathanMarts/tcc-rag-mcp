import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PrismaService } from "../database/prisma.service.js";

interface UploadedPdf {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  async createFromUpload(file: UploadedPdf) {
    // Signature check is a basic filter, not full PDF parsing or malware scanning.
    if (file.size === 0 || file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new BadRequestException("Arquivo inválido: o conteúdo não começa com a assinatura PDF.");
    }

    const filename = file.originalname.trim() || "documento.pdf";
    const id = randomUUID();
    const sha256 = createHash("sha256").update(file.buffer).digest("hex");
    const storageKey = `documents/${id}.pdf`;
    const storageRoot = resolve(process.env.DOCUMENT_STORAGE_PATH ?? "./storage");
    const absolutePath = join(storageRoot, storageKey);

    await mkdir(join(storageRoot, "documents"), { recursive: true });
    await writeFile(absolutePath, file.buffer, { flag: "wx" });

    try {
      const document = await this.prisma.document.create({
        data: {
          id,
          title: filename.replace(/\.pdf$/i, ""),
          originalFilename: filename,
          storageKey,
          sha256,
          sizeBytes: BigInt(file.size),
        },
      });
      return {
        id: document.id,
        title: document.title,
        originalFilename: document.originalFilename,
        sha256: document.sha256,
        sizeBytes: document.sizeBytes.toString(),
        createdAt: document.createdAt,
      };
    } catch (error) {
      await unlink(absolutePath).catch(() => undefined);
      throw new InternalServerErrorException("Não foi possível registrar o PDF no banco de dados.", {
        cause: error,
      });
    }
  }

  async list() {
    const documents = await this.prisma.document.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        originalFilename: true,
        sha256: true,
        sizeBytes: true,
        createdAt: true,
        activeProcessingRunId: true,
      },
    });
    return documents.map((document) => ({
      ...document,
      sizeBytes: document.sizeBytes.toString(),
    }));
  }
}
