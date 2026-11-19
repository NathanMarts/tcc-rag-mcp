import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { ChunkingQueueService } from "./chunking-queue.service.js";
import { ChunkingService } from "./chunking.service.js";

interface ProcessBody { chunkSize?: number; chunkOverlap?: number; unit?: string }

@Controller()
export class ChunkingController {
  constructor(
    private readonly queue: ChunkingQueueService,
    private readonly chunking: ChunkingService,
  ) {}

  @Post("extractions/:extractionRunId/processings")
  async enqueue(
    @Param("extractionRunId", new ParseUUIDPipe()) extractionRunId: string,
    @Body() body: ProcessBody,
  ) {
    if (!body || body.unit !== "CHARACTER"
      || typeof body.chunkSize !== "number"
      || typeof body.chunkOverlap !== "number") {
      throw new BadRequestException("Informe chunkSize, chunkOverlap e unit: CHARACTER.");
    }
    return this.queue.enqueue(extractionRunId, {
      chunkSize: body.chunkSize, chunkOverlap: body.chunkOverlap, unit: "CHARACTER",
    });
  }

  @Get("processings/:processingRunId")
  get(@Param("processingRunId", new ParseUUIDPipe()) processingRunId: string) {
    return this.chunking.get(processingRunId);
  }
}
