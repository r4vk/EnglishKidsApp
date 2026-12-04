import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { Db } from "../src/db/client.js";
import { useTestDb } from "./helpers/db.js";

const name = `${"b".repeat(64)}.mp3`;

describe("/media", () => {
  let db: Db;
  let close: () => Promise<void>;
  let app: Hono;
  beforeEach(async () => {
    ({ db, close } = await useTestDb());
    const mediaDir = await mkdtemp(join(tmpdir(), "ek-media-"));
    await writeFile(join(mediaDir, name), "ID3fake");
    app = createApp({ config: loadConfig({ EK_MEDIA_DIR: mediaDir }), db });
  });
  afterEach(async () => close());

  it("serves a media file with immutable cache", async () => {
    const res = await app.request(`/media/${name}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await res.text()).toBe("ID3fake");
  });

  it("advertises and serves byte ranges for iOS audio", async () => {
    const res = await app.request(`/media/${name}`, { headers: { Range: "bytes=0-1" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-1/7");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(await res.text()).toBe("ID");
  });

  it("serves an open-ended range", async () => {
    const res = await app.request(`/media/${name}`, { headers: { Range: "bytes=3-" } });
    expect(res.status).toBe(206);
    expect(await res.text()).toBe("fake");
  });

  it("rejects an unsatisfiable range", async () => {
    const res = await app.request(`/media/${name}`, { headers: { Range: "bytes=50-60" } });
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */7");
  });

  it("includes accept-ranges on full responses", async () => {
    expect((await app.request(`/media/${name}`)).headers.get("accept-ranges")).toBe("bytes");
  });

  it.each([
    "../package.json",
    "..%2Fpackage.json",
    "%2e%2e%2fpackage.json",
    "abc.mp3",
    `${"a".repeat(64)}.exe`,
    `${"a".repeat(64)}.mp3`,
  ])("rejects traversal or unknown file %s", async (p) => {
    expect((await app.request(`/media/${p}`)).status).toBe(404);
  });
});
