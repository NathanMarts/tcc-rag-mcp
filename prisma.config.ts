import "dotenv/config";
import { defineConfig, env } from "prisma/config";

// Proposta para Prisma ORM 7. Instalar versões compatíveis antes de validar.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
