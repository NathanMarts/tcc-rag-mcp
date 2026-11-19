import { Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import type { Queue } from "bullmq";
import { PrismaService } from "../database/prisma.service.js";
import { DOCUMENT_EXTRACTION_QUEUE } from "./queue.module.js";
import type { ExtractionTestJob } from "../extraction/extraction-test.processor.js";

@Controller("queue-test")
export class QueueTestController {
  constructor(
    @InjectQueue(DOCUMENT_EXTRACTION_QUEUE)
    private readonly queue: Queue<ExtractionTestJob>,
    private readonly prisma: PrismaService,
  ) {}

  @Post("documents/:documentId")
  async enqueue(@Param("documentId", new ParseUUIDPipe()) documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true },
    });
    if (!document) {
      throw new NotFoundException("Documento não encontrado.");
    }
    const job = await this.queue.add("verify-document", { documentId }, {
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { age: 3600, count: 100 },
      removeOnFail: { age: 86400, count: 100 },
    });
    return { jobId: job.id, queue: DOCUMENT_EXTRACTION_QUEUE };
  }

  @Get("jobs/:jobId")
  async status(@Param("jobId") jobId: string) {
    const job = await this.queue.getJob(jobId);
    if (!job) {
      throw new NotFoundException("Job não encontrado (ou já removido pela retenção).");
    }
    return {
      jobId: job.id,
      state: await job.getState(),
      attemptsMade: job.attemptsMade,
      result: job.returnvalue ?? null,
      failedReason: job.failedReason || null,
    };
  }
}
