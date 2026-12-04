import { mockProvider } from "./ai/mock-provider.js";
import { openaiProvider } from "./ai/openai-provider.js";
import { seedImageSource } from "./ai/seed-source.js";
import { webImageSource } from "./ai/web-source.js";
import { runWorker } from "./ai/worker-loop.js";
import { ConfigError, loadConfig, workerProblems } from "./config.js";
import { createDb } from "./db/client.js";

// The AI worker (spec 8): same image as the app, its own process. It does not migrate the database;
// the app does that, and the worker retries until the tables are there.

async function main(): Promise<void> {
  let config: ReturnType<typeof loadConfig>;
  try {
    config = loadConfig(process.env);
    const problems = workerProblems(config);
    if (problems.length > 0) throw new ConfigError(problems);
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(e.message);
      process.exit(1);
    }
    throw e;
  }

  const mock = config.aiProvider === "mock";
  const ai = mock ? mockProvider() : openaiProvider({ apiKey: config.openaiApiKey as string, config: config.openai });
  const images = mock ? seedImageSource() : webImageSource();
  const { db, close } = createDb(config.databaseUrl, { max: 2 });

  const ctrl = new AbortController();
  const stop = (signal: string) => {
    console.log(`${signal} received, finishing the current job`);
    ctrl.abort();
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));

  console.log(
    `englishkids worker ${config.version} started (${mock ? "mock" : "openai"}, budget $${config.monthlyBudgetUsd}/month)`,
  );
  await runWorker(
    { db, mediaDir: config.mediaDir, ai, images, budgetUsd: config.monthlyBudgetUsd, log: (m) => console.log(m) },
    { pollMs: config.workerPollMs, signal: ctrl.signal },
  );
  await close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
