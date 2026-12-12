import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./src/db/migrations",
  casing: "snake_case",
  dbCredentials: {
    url: process.env.DATABASE_OWNER_URL ?? "postgres://nis_owner:nis_owner@localhost:5432/nis_pulse",
  },
  strict: true,
  verbose: true,
});
