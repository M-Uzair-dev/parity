import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync("../../.env")) process.loadEnvFile("../../.env");

// Migrations take a lock that belongs to one connection. Neon's pooled address shares connections, so a lock can be
// left behind and block the next start. The same address without "-pooler" connects directly.
const url = (process.env.DATABASE_URL ?? "").replace(
  /^([^?]*@[^/?]*)-pooler\./,
  "$1.",
);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url },
});
