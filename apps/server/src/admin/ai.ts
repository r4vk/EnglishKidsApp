import type { AiStatus } from "@ek/shared";
import { Hono } from "hono";
import { monthSpentUsd, queueCounts } from "../ai/queue.js";
import type { AdminEnv } from "./auth.js";
import type { AdminDeps } from "./routes.js";

/** The panel's view of the AI pipeline: who does the work, this month's spending and the queue. */
export function aiRoutes({ db, config }: AdminDeps): Hono<AdminEnv> {
  return new Hono<AdminEnv>().get("/ai", async (c) => {
    const spentUsd = Math.round((await monthSpentUsd(db)) * 10_000) / 10_000;
    const status: AiStatus = {
      provider: config.aiProvider,
      spentUsd,
      budgetUsd: config.monthlyBudgetUsd,
      exhausted: spentUsd >= config.monthlyBudgetUsd,
      ...(await queueCounts(db)),
    };
    return c.json(status);
  });
}
