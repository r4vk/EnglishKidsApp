import type { Hono } from "hono";
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey, SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { type Config, loadConfig } from "../src/config.js";
import type { Db } from "../src/db/client.js";
import { useTestDb } from "./helpers/db.js";

const TEAM = "team.example.com";
const AUD = "aud-1";

let db: Db;
let close: () => Promise<void>;
let privateKey: CryptoKey;
let jwks: JWTVerifyGetKey;
let foreignKey: CryptoKey;

beforeAll(async () => {
  ({ db, close } = await useTestDb());
  const pair = await generateKeyPair("RS256", { extractable: true });
  privateKey = pair.privateKey;
  jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: "RS256", kid: "k1" }] });
  foreignKey = (await generateKeyPair("RS256")).privateKey;
});
afterAll(async () => close());

const devConfig = (): Config => loadConfig({});
const prodConfig = (): Config => ({
  ...loadConfig({}),
  appEnv: "prod",
  cfAccessTeamDomain: TEAM,
  cfAccessAud: AUD,
  adminEmails: ["admin@example.com"],
});

const token = (opts: { email?: string; aud?: string; exp?: string; key?: CryptoKey } = {}) =>
  new SignJWT({ email: opts.email ?? "Admin@Example.com" })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(`https://${TEAM}`)
    .setAudience(opts.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "5m")
    .sign(opts.key ?? privateKey);

const app = (config: Config): Hono => createApp({ config, db, jwks });
const me = (a: Hono, jwt?: string) =>
  a.request("/api/admin/me", { headers: jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {} });

describe("admin access", () => {
  it("dev skips verification and reports a dev identity", async () => {
    const res = await me(app(devConfig()));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email: "dev@localhost", env: "dev" });
  });

  it("prod without Access settings keeps the panel closed and the children's part open", async () => {
    const closed = app({ ...prodConfig(), cfAccessTeamDomain: null, cfAccessAud: null });
    for (const jwt of [undefined, await token()]) {
      const res = await me(closed, jwt);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "admin_not_configured" });
    }
    expect((await closed.request("/api/content")).status).toBe(200);
  });

  it("prod rejects a request without a token", async () => {
    const res = await me(app(prodConfig()));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });

  it("prod accepts a valid token for a listed admin", async () => {
    const res = await me(app(prodConfig()), await token());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email: "admin@example.com", env: "prod" });
  });

  it("prod rejects a token for someone else", async () => {
    const res = await me(app(prodConfig()), await token({ email: "kid@example.com" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  });

  it("prod rejects a wrong audience, an expired token and a foreign key", async () => {
    const a = app(prodConfig());
    for (const jwt of [
      await token({ aud: "other" }),
      await token({ exp: "-1m" }),
      await token({ key: foreignKey }),
      "not-a-jwt",
    ]) {
      expect((await me(a, jwt)).status).toBe(401);
    }
  });

  it("rejects a write without a same-origin Origin", async () => {
    const a = app(devConfig());
    const post = (headers: Record<string, string>) =>
      a.request("/api/admin/chapters", { method: "POST", headers, body: "{}" });
    const evil = await post({ Origin: "https://evil.example" });
    expect(evil.status).toBe(403);
    expect(await evil.json()).toEqual({ error: "cross_site" });
    expect((await post({})).status).toBe(403);
    expect((await post({ "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await post({ Origin: "http://localhost" })).status).not.toBe(403);
    expect((await post({ "Sec-Fetch-Site": "same-origin" })).status).not.toBe(403);
  });

  // Behind the Cloudflare Tunnel the app gets plain http from cloudflared, while the browser's Origin is https.
  it("accepts a panel write that came through the tunnel", async () => {
    const a = app(devConfig());
    const post = (headers: Record<string, string>) =>
      a.request("http://english.example.org/api/admin/chapters", {
        method: "POST",
        headers: { Host: "english.example.org", "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ number: 1, title: "x" }),
      });
    expect((await post({ Origin: "https://english.example.org", "Sec-Fetch-Site": "same-origin" })).status).toBe(201);
    expect((await post({ Origin: "https://english.example.org" })).status).not.toBe(403);
    expect((await post({ Origin: "https://evil.example" })).status).toBe(403);
    expect((await post({ Origin: "https://english.example.org.evil.example" })).status).toBe(403);
    // the browser's own verdict wins when it gives one
    expect((await post({ Origin: "https://english.example.org", "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await post({ Origin: "https://english.example.org", "Sec-Fetch-Site": "same-site" })).status).toBe(403);
  });

  it("public routes stay open", async () => {
    expect((await app(prodConfig()).request("/api/content")).status).toBe(200);
  });
});
