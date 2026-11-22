import { Module } from "@nestjs/common";
import { DocumentsController } from "./documents.controller.js";
import { DocumentsService } from "./documents.service.js";
import { DocumentActivationController } from "./document-activation.controller.js";
import { DocumentActivationService } from "./document-activation.service.js";

@Module({
  controllers: [DocumentsController, DocumentActivationController],
  providers: [DocumentsService, DocumentActivationService],
})
export class DocumentsModule {}
