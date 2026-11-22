import { Controller, Get, Header, Res, ServiceUnavailableException } from "@nestjs/common";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Response } from "express";
import { BackofficeService } from "./backoffice.service.js";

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
  async page(@Res() response: Response): Promise<void> {
    this.ensureEnabled();
    const content = await readFile(resolve(process.cwd(), "public/backoffice.html"), "utf8");
    response.type("html").send(content);
  }

  @Get("api/overview")
  @Header("Cache-Control", "no-store")
  overview() {
    this.ensureEnabled();
    return this.backoffice.overview();
  }
}
