import { Controller, Get, Header, ServiceUnavailableException } from "@nestjs/common";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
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
  @Header("Content-Type", "text/html; charset=utf-8")
  async page(): Promise<string> {
    this.ensureEnabled();
    return readFile(resolve(process.cwd(), "public/backoffice.html"), "utf8");
  }

  @Get("api/overview")
  @Header("Cache-Control", "no-store")
  overview() {
    this.ensureEnabled();
    return this.backoffice.overview();
  }
}
