import { Health } from "@ek/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { Db } from "../src/db/client.js";
import { useTestDb } from "./helpers/db.js";

describe("/healthz", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeEach(async () => {
    ({ db, close } = await useTestDb());
  });
  afterEach(async () => close());

  it("reports healthy", async () => {
    const res = await createApp({ config: loadConfig({ EK_BUILD_SHA: "abc" }), db }).request("/healthz");
    expect(res.status).toBe(200);
    expect(Health.parse(await res.json())).toMatchObject({ env: "dev", build_sha: "abc", db: "ok" });
    expect(res.headers.get("x-app-env")).toBe("dev");
  });

  it("reports db error", async () => {
    const app = createApp({
      config: loadConfig({}),
      db,
      pingDb: async () => {
        throw new Error("down");
      },
    });
    const res = await app.request("/healthz");
    expect(res.status).toBe(503);
    expect(Health.parse(await res.json()).db).toBe("error");
  });

  it("reports db error when the ping hangs", async () => {
    const app = createApp({
      config: loadConfig({}),
      db,
      pingDb: () => new Promise(() => {}),
      healthTimeoutMs: 50,
    });
    const started = Date.now();
    const res = await app.request("/healthz");
    expect(res.status).toBe(503);
    expect(Health.parse(await res.json()).db).toBe("error");
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("returns json 404 for unknown api route", async () => {
    const res = await createApp({ config: loadConfig({}), db }).request("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});
