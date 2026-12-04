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
  // Not set up yet: the panel stays closed (fail closed); the children's part runs normally.
  if (!team || !audience) return async (c) => c.json({ error: "admin_not_configured" }, 503);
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

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/**
 * The Access cookie is sent with cross-site form posts too, so a write must prove it comes from the panel.
 * The browser's own Sec-Fetch-Site decides when present; otherwise the Origin's host must be the host the
 * request was sent to. Only the host is compared: behind the Cloudflare Tunnel the app receives plain http
 * from cloudflared, while the browser's Origin says https.
 */
export function sameOriginWrites(): MiddlewareHandler {
  return async (c, next) => {
    if (WRITES.has(c.req.method)) {
      const site = c.req.header("sec-fetch-site");
      const origin = c.req.header("origin");
      const ok = site
        ? site === "same-origin"
        : origin !== undefined && hostOf(origin) === (c.req.header("host") ?? hostOf(c.req.url));
      if (!ok) return c.json({ error: "cross_site" }, 403);
    }
    await next();
  };
}
