import { sql } from "drizzle-orm";
import { Hono } from "hono";
import type { Config } from "./config.js";
import type { Db } from "./db/client.js";
import { healthRoutes } from "./routes/health.js";

export interface AppDeps {
  config: Config;
  db: Db;
  pingDb?: () => Promise<void>;
}

export function createApp(deps: AppDeps): Hono {
  const { config, db } = deps;
  const pingDb =
    deps.pingDb ??
    (async () => {
      await db.execute(sql`select 1`);
    });

  const app = new Hono();

  if (config.appEnv !== "prod") {
    app.use("*", async (c, next) => {
      await next();
      c.header("X-App-Env", config.appEnv);
    });
  }

  app.route("/", healthRoutes(config, pingDb));

  app.notFound((c) =>
    c.req.path.startsWith("/api/") ? c.json({ error: "not_found" }, 404) : c.text("Not found", 404),
  );
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "internal_error" }, 500);
  });

  return app;
}
