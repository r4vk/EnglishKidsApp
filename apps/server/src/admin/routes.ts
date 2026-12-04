import { Hono } from "hono";
import type { JWTVerifyGetKey } from "jose";
import type { Config } from "../config.js";
import type { ContentCache } from "../content-cache.js";
import type { Db } from "../db/client.js";
import { aiRoutes } from "./ai.js";
import { type AdminEnv, accessAuth, sameOriginWrites } from "./auth.js";
import { chapterRoutes } from "./chapters.js";
import { errorResponse } from "./http.js";
import { uploadRoutes } from "./uploads.js";
import { wordRoutes } from "./words.js";

export interface AdminDeps {
  config: Config;
  db: Db;
  /** Public snapshot; every admin write invalidates it so children get the change on their next load. */
  content: ContentCache;
  /** Tests pass a local key set; production fetches Cloudflare's. */
  jwks?: JWTVerifyGetKey;
}

export function adminRoutes(deps: AdminDeps): Hono<AdminEnv> {
  const { config } = deps;
  const app = new Hono<AdminEnv>().basePath("/api/admin");
  app.use("*", sameOriginWrites());
  app.use("*", accessAuth(config, { jwks: deps.jwks }));
  app.get("/me", (c) => c.json({ email: c.var.adminEmail, env: config.appEnv }));
  app.route("/", chapterRoutes(deps));
  app.route("/", wordRoutes(deps));
  app.route("/", uploadRoutes(deps));
  app.route("/", aiRoutes(deps));
  app.onError(errorResponse);
  return app;
}
