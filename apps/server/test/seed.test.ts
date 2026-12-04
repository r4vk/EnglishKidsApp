import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ContentBundle, Credit } from "@ek/shared";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { Db } from "../src/db/client.js";
import { assets, chapters, words } from "../src/db/schema.js";
import { seed, seedAllowed } from "../src/seed/seed.js";
import { useTestDb } from "./helpers/db.js";

describe("seed", () => {
  let db: Db;
  let close: () => Promise<void>;
  let app: Hono;
  let tmpMedia: string;
  beforeEach(async () => {
    ({ db, close } = await useTestDb());
    tmpMedia = await mkdtemp(join(tmpdir(), "ek-seed-"));
    app = createApp({ config: loadConfig({ EK_MEDIA_DIR: tmpMedia }), db });
  });
  afterEach(async () => close());

  it("seeds two visible chapters", async () => {
    expect(await seed(db, tmpMedia)).toEqual({ chapters: 2, words: 7 });
    const list = ContentBundle.parse(await (await app.request("/api/content")).json()).chapters;
    expect(list.map((c) => c.title)).toEqual(["Animals", "Fruit"]);
    expect(list.map((c) => c.words.length)).toEqual([4, 3]);
  });

  it("leaves no half chapter when storing a file fails", async () => {
    const notADir = join(tmpMedia, "file");
    await writeFile(notADir, "x");
    await expect(seed(db, notADir)).rejects.toThrow();
    expect(await db.select().from(chapters)).toEqual([]);
  });

  it("refuses to run against prod unless asked", () => {
    expect(seedAllowed("prod", [])).toBe(false);
    expect(seedAllowed("prod", ["--allow-prod"])).toBe(true);
    expect(seedAllowed("dev", [])).toBe(true);
  });

  it("is idempotent", async () => {
    await seed(db, tmpMedia);
    expect(await seed(db, tmpMedia)).toEqual({ chapters: 0, words: 0 });
    expect(await db.select().from(words)).toHaveLength(7);
    expect(await db.select().from(assets)).toHaveLength(14);
  });

  it("restores missing media files when the database is already seeded", async () => {
    await seed(db, tmpMedia);
    const freshMedia = await mkdtemp(join(tmpdir(), "ek-seed-fresh-"));
    expect(await seed(db, freshMedia)).toEqual({ chapters: 0, words: 0 });
    expect(await readdir(freshMedia)).toHaveLength(14);
  });

  it("copies media under content hash names", async () => {
    await seed(db, tmpMedia);
    const files = await readdir(tmpMedia);
    expect(files).toHaveLength(14);
    for (const f of files) expect(f).toMatch(/^[a-f0-9]{64}\.(svg|mp3)$/);
  });

  it("serves seeded media", async () => {
    await seed(db, tmpMedia);
    const [ch] = ContentBundle.parse(await (await app.request("/api/content")).json()).chapters;
    const res = await app.request(ch!.coverImageUrl!);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
  });

  it("credits OpenMoji", async () => {
    await seed(db, tmpMedia);
    const credits = Credit.array().parse(await (await app.request("/api/credits")).json());
    expect(credits).toHaveLength(7);
    expect(credits[0]).toMatchObject({ license: "CC BY-SA 4.0", author: "OpenMoji" });
  });
});
