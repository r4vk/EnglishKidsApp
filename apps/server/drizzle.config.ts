import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.EK_DATABASE_URL ?? "postgres://ek:dev@localhost:5432/englishkids" },
});
