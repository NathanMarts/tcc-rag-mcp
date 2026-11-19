import { Controller, Get, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { ExtractionService } from "./extraction.service.js";

@Controller("documents/:documentId/extractions")
export class ExtractionController {
  constructor(private readonly extraction: ExtractionService) {}

  @Post()
  enqueue(@Param("documentId", new ParseUUIDPipe()) documentId: string) {
    return this.extraction.enqueue(documentId);
  }

  @Get(":extractionRunId")
  get(
    @Param("documentId", new ParseUUIDPipe()) documentId: string,
    @Param("extractionRunId", new ParseUUIDPipe()) extractionRunId: string,
  ) {
    return this.extraction.get(documentId, extractionRunId);
  }
}
