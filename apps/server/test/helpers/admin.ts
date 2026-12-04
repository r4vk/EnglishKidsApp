import type { Hono } from "hono";
import { vi } from "vitest";
import { createApp } from "../../src/app.js";
import { type Config, loadConfig } from "../../src/config.js";
import { ContentCache } from "../../src/content-cache.js";
import type { Db } from "../../src/db/client.js";
import { loadContent } from "../../src/visibility.js";

/** The app in dev (no Access) with a spy on content invalidation, and a request helper that sends JSON from the panel's origin. */
export function adminApp(db: Db, config: Partial<Config> = {}) {
  const content = new ContentCache(() => loadContent(db));
  const invalidate = vi.spyOn(content, "invalidate");
  const app: Hono = createApp({ config: { ...loadConfig({}), ...config }, db, content });
  const call = (method: string, path: string, body?: unknown) =>
    app.request(`/api/admin${path}`, {
      method,
      headers: { Origin: "http://localhost", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const json = async (method: string, path: string, body?: unknown) => {
    const res = await call(method, path, body);
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  return { app, content, invalidate, call, json };
}
