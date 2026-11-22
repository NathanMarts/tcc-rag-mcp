import {
  BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe,
  Put, ServiceUnavailableException,
} from "@nestjs/common";
import { DocumentActivationService } from "./document-activation.service.js";

interface ActivationRequest {
  processingRunId?: unknown;
}

/**
 * Local administrative route: write operations are disabled unless explicitly opted in.
 * Authentication and authorization are required before exposing this API publicly.
 */
@Controller("documents/:documentId/active-processing-run")
export class DocumentActivationController {
  constructor(private readonly activation: DocumentActivationService) {}

  @Get()
  get(@Param("documentId", new ParseUUIDPipe()) documentId: string) {
    return this.activation.get(documentId);
  }

  @Put()
  activate(
    @Param("documentId", new ParseUUIDPipe()) documentId: string,
    @Body() body: ActivationRequest,
  ) {
    this.requireWriteEnabled();
    if (!body || typeof body.processingRunId !== "string") {
      throw new BadRequestException("Informe processingRunId como UUID.");
    }
    return this.activation.activate(documentId, body.processingRunId);
  }

  @Delete()
  deactivate(@Param("documentId", new ParseUUIDPipe()) documentId: string) {
    this.requireWriteEnabled();
    return this.activation.deactivate(documentId);
  }

  private requireWriteEnabled() {
    if (process.env.DOCUMENT_ACTIVATION_ENABLED !== "true") {
      throw new ServiceUnavailableException("Ativação de versões desabilitada neste ambiente.");
    }
  }
}
