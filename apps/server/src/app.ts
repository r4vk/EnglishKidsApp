import { sql } from "drizzle-orm";
import { Hono } from "hono";
import type { JWTVerifyGetKey } from "jose";
import { adminRoutes } from "./admin/routes.js";
import type { Config } from "./config.js";
import { ContentCache } from "./content-cache.js";
import type { Db } from "./db/client.js";
import { healthRoutes } from "./routes/health.js";
import { mediaRoutes } from "./routes/media.js";
import { publicRoutes } from "./routes/public.js";
import { spaRoutes } from "./routes/spa.js";
import { loadContent } from "./visibility.js";

export interface AppDeps {
  config: Config;
  db: Db;
  pingDb?: () => Promise<void>;
  /** How long /healthz waits for the database before answering 503. */
  healthTimeoutMs?: number;
  /** Public content snapshot; admin routes (M3) call `invalidate()` after every write. */
  content?: ContentCache;
  /** Cloudflare Access key set override, for tests. */
  jwks?: JWTVerifyGetKey;
}

export function createApp(deps: AppDeps): Hono {
  const { config, db } = deps;
  const pingDb =
    deps.pingDb ??
    (async () => {
      await db.execute(sql`select 1`);
    });

  const content = deps.content ?? new ContentCache(() => loadContent(db));
  const app = new Hono();

  if (config.appEnv !== "prod") {
    app.use("*", async (c, next) => {
      await next();
      c.header("X-App-Env", config.appEnv);
    });
  }

  app.route("/", healthRoutes(config, pingDb, deps.healthTimeoutMs ?? 2000));
  app.route("/", publicRoutes(content));
  app.route("/", mediaRoutes(config.mediaDir));
  app.route("/", adminRoutes({ config, db, content, jwks: deps.jwks }));
  app.route("/", spaRoutes(config.webDir)); // last: catch-all for client routes

  app.notFound((c) =>
    c.req.path.startsWith("/api/") ? c.json({ error: "not_found" }, 404) : c.text("Not found", 404),
  );
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "internal_error" }, 500);
  });

  return app;
}
