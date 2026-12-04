import type { Health } from "@ek/shared";
import { Hono } from "hono";
import type { Config } from "../config.js";

/** A ping that does not answer within `timeoutMs` counts as a database error. */
async function pingWithTimeout(pingDb: () => Promise<void>, timeoutMs: number): Promise<Health["db"]> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<Health["db"]>((resolve) => {
    timer = setTimeout(() => resolve("error"), timeoutMs);
  });
  const ping = pingDb().then(
    () => "ok" as const,
    () => "error" as const,
  );
  try {
    return await Promise.race([ping, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function healthRoutes(config: Config, pingDb: () => Promise<void>, timeoutMs: number): Hono {
  return new Hono().get("/healthz", async (c) => {
    const db = await pingWithTimeout(pingDb, timeoutMs);
    const body: Health = { env: config.appEnv, version: config.version, build_sha: config.buildSha, db };
    c.header("Cache-Control", "no-store");
    return c.json(body, db === "ok" ? 200 : 503);
  });
}
