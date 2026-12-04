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
  openai: OpenAiConfig;
  workerPollMs: number;
}

export interface OpenAiConfig {
  visionModel: string;
  imageModel: string;
  imageQuality: "low" | "medium" | "high";
  /** speech: /v1/audio/speech; chat-audio: Chat Completions with audio output (for after speech models retire). */
  ttsMode: "speech" | "chat-audio";
  ttsModel: string;
  ttsVoice: string;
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
  EK_OPENAI_VISION_MODEL: z.string().default("gpt-5-mini"),
  EK_OPENAI_IMAGE_MODEL: z.string().default("gpt-image-2"),
  EK_OPENAI_IMAGE_QUALITY: z.enum(["low", "medium", "high"]).default("medium"),
  EK_OPENAI_TTS_MODE: z.enum(["speech", "chat-audio"]).default("speech"),
  EK_OPENAI_TTS_MODEL: optional,
  EK_OPENAI_TTS_VOICE: z.string().default("fable"),
  EK_WORKER_POLL_MS: z.coerce.number().int().positive().default(2000),
});

const DEFAULT_TTS_MODEL = { speech: "gpt-4o-mini-tts", "chat-audio": "gpt-audio-1.5" } as const;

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
    openai: {
      visionModel: e.EK_OPENAI_VISION_MODEL,
      imageModel: e.EK_OPENAI_IMAGE_MODEL,
      imageQuality: e.EK_OPENAI_IMAGE_QUALITY,
      ttsMode: e.EK_OPENAI_TTS_MODE,
      ttsModel: e.EK_OPENAI_TTS_MODEL ?? DEFAULT_TTS_MODEL[e.EK_OPENAI_TTS_MODE],
      ttsVoice: e.EK_OPENAI_TTS_VOICE,
    },
    workerPollMs: e.EK_WORKER_POLL_MS,
  };
  if (config.appEnv === "prod") {
    const problems = prodProblems(config);
    if (problems.length > 0) throw new ConfigError(problems);
  }
  return config;
}
