import type { MiddlewareHandler } from "hono";
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";
import type { Config } from "../config.js";

export type AdminEnv = { Variables: { adminEmail: string } };

const DEV_EMAIL = "dev@localhost";

/**
 * Cloudflare Access already guards /admin* and /api/admin* at the edge; the app checks the signed
 * assertion again (spec 7.6), so a request that reaches the server some other way gets nothing.
 */
export function accessAuth(config: Config, opts: { jwks?: JWTVerifyGetKey } = {}): MiddlewareHandler<AdminEnv> {
  if (config.appEnv === "dev") {
    return async (c, next) => {
      c.set("adminEmail", DEV_EMAIL);
      await next();
    };
  }
  const team = config.cfAccessTeamDomain;
  const audience = config.cfAccessAud;
  if (!team || !audience) throw new Error("Cloudflare Access is not configured"); // loadConfig refuses this in prod
  const issuer = `https://${team}`;
  const jwks = opts.jwks ?? createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  const admins = new Set(config.adminEmails);

  return async (c, next) => {
    const assertion = c.req.header("cf-access-jwt-assertion");
    if (!assertion) return c.json({ error: "unauthorized" }, 401);
    let email: unknown;
    try {
      ({
        payload: { email },
      } = await jwtVerify(assertion, jwks, { issuer, audience }));
    } catch {
      return c.json({ error: "unauthorized" }, 401);
    }
    if (typeof email !== "string" || !admins.has(email.toLowerCase())) return c.json({ error: "forbidden" }, 403);
    c.set("adminEmail", email.toLowerCase());
    await next();
  };
}

const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * The Access cookie is sent with cross-site form posts too, so a write must prove it comes from the panel:
 * an Origin equal to ours, or the browser's own Sec-Fetch-Site: same-origin.
 */
export function sameOriginWrites(): MiddlewareHandler {
  return async (c, next) => {
    if (WRITES.has(c.req.method)) {
      const origin = c.req.header("origin");
      const site = c.req.header("sec-fetch-site");
      const ok = origin ? origin === new URL(c.req.url).origin : site === "same-origin";
      if (!ok) return c.json({ error: "cross_site" }, 403);
    }
    await next();
  };
}
