import type { Health } from "@ek/shared";
import { Hono } from "hono";
import type { Config } from "../config.js";

export function healthRoutes(config: Config, pingDb: () => Promise<void>): Hono {
  return new Hono().get("/healthz", async (c) => {
    let db: Health["db"] = "ok";
    try {
      await pingDb();
    } catch {
      db = "error";
    }
    const body: Health = { env: config.appEnv, version: config.version, build_sha: config.buildSha, db };
    c.header("Cache-Control", "no-store");
    return c.json(body, db === "ok" ? 200 : 503);
  });
}
