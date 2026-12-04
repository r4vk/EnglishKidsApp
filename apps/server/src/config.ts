import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export type AppEnv = "dev" | "prod";

export interface Config {
  appEnv: AppEnv;
  port: number;
  databaseUrl: string;
  mediaDir: string;
  webDir: string;
  version: string;
  buildSha: string;
  adminEmails: string[];
  cfAccessTeamDomain: string | null;
  cfAccessAud: string | null;
  aiProvider: "mock" | "openai";
  openaiApiKey: string | null;
  monthlyBudgetUsd: number;
}

export class ConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid configuration:\n- ${problems.join("\n- ")}`);
    this.name = "ConfigError";
  }
}

// Paths resolve from this file so they work both from src/ (tsx) and dist/ (node).
const packageVersion = (): string =>
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version as string;
const defaultWebDir = fileURLToPath(new URL("../../web/dist", import.meta.url));

const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null));

const Env = z.object({
  EK_APP_ENV: z.enum(["dev", "prod"]).default("dev"),
  EK_PORT: z.coerce.number().int().positive().default(3000),
  EK_DATABASE_URL: z.string().default("postgres://ek:dev@localhost:5432/englishkids"),
  EK_MEDIA_DIR: z.string().default("./media"),
  EK_WEB_DIR: z.string().default(defaultWebDir),
  EK_VERSION: optional,
  EK_BUILD_SHA: z.string().default("dev"),
  EK_ADMIN_EMAILS: z.string().default(""),
  EK_CF_ACCESS_TEAM_DOMAIN: optional,
  EK_CF_ACCESS_AUD: optional,
  EK_AI_PROVIDER: z.enum(["mock", "openai"]).default("mock"),
  EK_OPENAI_API_KEY: optional,
  EK_MONTHLY_BUDGET_USD: z.coerce.number().nonnegative().default(5),
});

const DEV_PASSWORD = "dev";

function prodProblems(c: Config): string[] {
  const problems: string[] = [];
  let dbPassword = "";
  try {
    dbPassword = decodeURIComponent(new URL(c.databaseUrl).password);
  } catch {
    problems.push("EK_DATABASE_URL is not a valid URL");
  }
  if (dbPassword === "" || dbPassword === DEV_PASSWORD) problems.push("EK_DATABASE_URL uses a missing or dev password");
  if (c.adminEmails.length === 0) problems.push("EK_ADMIN_EMAILS must list at least one admin");
  if (!c.cfAccessTeamDomain) problems.push("EK_CF_ACCESS_TEAM_DOMAIN is required in prod");
  if (!c.cfAccessAud) problems.push("EK_CF_ACCESS_AUD is required in prod");
  if (c.aiProvider !== "openai") problems.push("EK_AI_PROVIDER must be openai in prod");
  if (!c.openaiApiKey) problems.push("EK_OPENAI_API_KEY is required in prod");
  if (c.buildSha === "dev") problems.push("EK_BUILD_SHA must be set to the image commit in prod");
  return problems;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = Env.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  }
  const e = parsed.data;
  const config: Config = {
    appEnv: e.EK_APP_ENV,
    port: e.EK_PORT,
    databaseUrl: e.EK_DATABASE_URL,
    mediaDir: e.EK_MEDIA_DIR,
    webDir: e.EK_WEB_DIR,
    version: e.EK_VERSION ?? packageVersion(),
    buildSha: e.EK_BUILD_SHA,
    adminEmails: e.EK_ADMIN_EMAILS.split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    cfAccessTeamDomain: e.EK_CF_ACCESS_TEAM_DOMAIN,
    cfAccessAud: e.EK_CF_ACCESS_AUD,
    aiProvider: e.EK_AI_PROVIDER,
    openaiApiKey: e.EK_OPENAI_API_KEY,
    monthlyBudgetUsd: e.EK_MONTHLY_BUDGET_USD,
  };
  if (config.appEnv === "prod") {
    const problems = prodProblems(config);
    if (problems.length > 0) throw new ConfigError(problems);
  }
  return config;
}
