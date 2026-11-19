import { Controller, Get } from "@nestjs/common";
import { PrismaService } from "./database/prisma.service.js";

@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  health(): { status: string } {
    return { status: "ok" };
  }

  @Get("database")
  async database(): Promise<{ status: string; database: string }> {
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: "ok", database: "postgresql" };
  }
}
