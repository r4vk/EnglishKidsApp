import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { Db } from "../src/db/client.js";
import { useTestDb } from "./helpers/db.js";

describe("spa", () => {
  let db: Db;
  let close: () => Promise<void>;
  let app: Hono;
  beforeEach(async () => {
    ({ db, close } = await useTestDb());
    const webDir = await mkdtemp(join(tmpdir(), "ek-web-"));
    await mkdir(join(webDir, "assets"));
    await writeFile(join(webDir, "index.html"), "<!doctype html><title>EK</title>");
    await writeFile(join(webDir, "assets", "app-abc123.js"), "console.log(1)");
    await writeFile(join(webDir, "favicon.svg"), "<svg/>");
    await writeFile(join(webDir, "sw.js"), "self.addEventListener('fetch', () => {})");
    app = createApp({ config: loadConfig({ EK_WEB_DIR: webDir }), db });
  });
  afterEach(async () => close());

  it("serves index for root and client routes", async () => {
    for (const p of ["/", "/chapter/1", "/admin/words"]) {
      const res = await app.request(p);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(res.headers.get("cache-control")).toBe("no-cache");
    }
  });

  it("serves hashed assets as immutable", async () => {
    const res = await app.request("/assets/app-abc123.js");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("immutable");
  });

  it("serves index for a client route with a dot, but not for a missing file", async () => {
    const page = await app.request("/admin/words/v1.2", { headers: { Accept: "text/html,*/*" } });
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toContain("text/html");
    expect((await app.request("/logo.png", { headers: { Accept: "image/*" } })).status).toBe(404);
    expect((await app.request("/assets/gone.js", { headers: { Accept: "text/html" } })).status).toBe(404);
  });

  it("serves other static files", async () => {
    expect((await app.request("/favicon.svg")).status).toBe(200);
  });

  it("serves the service worker without caching", async () => {
    const res = await app.request("/sw.js");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(res.headers.get("content-type")).toContain("javascript");
  });

  it("returns 404 for missing static files and traversal", async () => {
    expect((await app.request("/assets/missing.js")).status).toBe(404);
    expect((await app.request("/assets/..%2f..%2fetc%2fpasswd")).status).toBe(404);
  });

  it("does not shadow api 404", async () => {
    const res = await app.request("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});
