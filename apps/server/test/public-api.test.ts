import { ContentBundle, Credit } from "@ek/shared";
import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { Db } from "../src/db/client.js";
import { chapters } from "../src/db/schema.js";
import { useTestDb } from "./helpers/db.js";
import { makeAsset, makeChapter } from "./helpers/fixtures.js";

const contentOf = async (app: Hono) => ContentBundle.parse(await (await app.request("/api/content")).json());

describe("GET /api/content", () => {
  let db: Db;
  let close: () => Promise<void>;
  let app: Hono;
  beforeEach(async () => {
    ({ db, close } = await useTestDb());
    app = createApp({ config: loadConfig({}), db });
  });
  afterEach(async () => close());

  it("lists only published chapters with at least 2 visible words", async () => {
    await makeChapter(db, { number: 1, status: "published", words: [{ text: "cat" }, { text: "dog" }] });
    await makeChapter(db, { number: 2, status: "draft", words: [{ text: "a" }, { text: "b" }] });
    await makeChapter(db, { number: 3, status: "hidden", words: [{ text: "c" }, { text: "d" }] });
    const { chapters: list } = await contentOf(app);
    expect(list.map((c) => c.number)).toEqual([1]);
    expect(list[0]).toMatchObject({ title: "Chapter 1", coverImageUrl: expect.stringMatching(/^\/media\//) });
    expect(list[0]?.words.map((w) => w.text)).toEqual(["cat", "dog"]);
  });

  it("orders chapters by sort order then number", async () => {
    await makeChapter(db, { number: 2, status: "published", words: [{ text: "a" }, { text: "b" }] });
    await makeChapter(db, { number: 1, status: "published", words: [{ text: "c" }, { text: "d" }] });
    expect((await contentOf(app)).chapters.map((c) => c.number)).toEqual([1, 2]);
  });

  it("hides chapter with fewer than 2 visible words", async () => {
    await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "cat" }, { text: "dog", approved: false }],
    });
    expect((await contentOf(app)).chapters).toEqual([]);
  });

  it("skips approved word missing an asset", async () => {
    await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "cat" }, { text: "dog" }, { text: "fox", audio: false }, { text: "owl", image: false }],
    });
    expect((await contentOf(app)).chapters[0]?.words.map((w) => w.text)).toEqual(["cat", "dog"]);
  });

  it("an approved word without English text is never visible", async () => {
    await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "cat" }, { text: "dog" }, { text: null, textPl: "lis" }],
    });
    expect((await contentOf(app)).chapters[0]?.words.map((w) => w.text)).toEqual(["cat", "dog"]);
  });

  it("content never contains text_pl", async () => {
    await makeChapter(db, {
      number: 1,
      status: "published",
      words: [
        { text: "cat", textPl: "kotek" },
        { text: "dog", textPl: "piesek" },
      ],
    });
    const raw = await (await app.request("/api/content")).text();
    expect(raw).toContain("cat");
    expect(raw).not.toContain("kotek");
    expect(raw).not.toContain("piesek");
  });

  it("uses the chosen cover word when it is visible", async () => {
    const ch = await makeChapter(db, { number: 1, status: "published", words: [{ text: "cat" }, { text: "dog" }] });
    await db.update(chapters).set({ coverWordId: ch.words[1]!.id }).where(eq(chapters.id, ch.id));
    const [chapter] = (await contentOf(app)).chapters;
    expect(chapter?.coverImageUrl).toBe(chapter?.words[1]?.imageUrl);
  });

  it("preserves word text", async () => {
    await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "ice cream" }, { text: "o'clock" }, { text: "T-shirt" }],
    });
    expect((await contentOf(app)).chapters[0]?.words.map((w) => w.text)).toEqual(["ice cream", "o'clock", "T-shirt"]);
  });

  it("asks the browser to revalidate with an etag", async () => {
    const res = await app.request("/api/content");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(res.headers.get("etag")).toMatch(/^"[a-f0-9]{16}"$/);
  });

  it("answers 304 without a body when the etag matches", async () => {
    await makeChapter(db, { number: 1, status: "published", words: [{ text: "cat" }, { text: "dog" }] });
    const etag = (await app.request("/api/content")).headers.get("etag") as string;
    const res = await app.request("/api/content", { headers: { "If-None-Match": etag } });
    expect(res.status).toBe(304);
    expect(await res.text()).toBe("");
    expect(res.headers.get("etag")).toBe(etag);
  });

  it("returns the version matching the etag", async () => {
    const res = await app.request("/api/content");
    expect(`"${ContentBundle.parse(await res.json()).version}"`).toBe(res.headers.get("etag"));
  });

  it("drops the public old chapter endpoints", async () => {
    expect((await app.request("/api/chapters")).status).toBe(404);
  });
});

describe("GET /api/credits", () => {
  let db: Db;
  let close: () => Promise<void>;
  let app: Hono;
  beforeEach(async () => {
    ({ db, close } = await useTestDb());
    app = createApp({ config: loadConfig({}), db });
  });
  afterEach(async () => close());

  it("lists credits without duplicates", async () => {
    const shared = await makeAsset(db, "image", "CC BY 4.0");
    await makeChapter(db, {
      number: 1,
      status: "published",
      words: [
        { text: "cat", imageAssetId: shared.id },
        { text: "kitty", imageAssetId: shared.id },
      ],
    });
    const credits = Credit.array().parse(await (await app.request("/api/credits")).json());
    expect(credits).toHaveLength(1);
    expect(credits[0]).toMatchObject({ license: "CC BY 4.0", author: "Test Author" });
  });

  it("omits credits for unlicensed or invisible images", async () => {
    const unlicensed = await makeAsset(db, "image", null);
    await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "cat", imageAssetId: unlicensed.id }, { text: "dog" }],
    });
    await makeChapter(db, { number: 2, status: "draft", words: [{ text: "a" }, { text: "b" }] });
    expect(Credit.array().parse(await (await app.request("/api/credits")).json())).toHaveLength(1);
  });
});

it("a failing content load is not cached as public", async () => {
  const { publicRoutes } = await import("../src/routes/public.js");
  const { ContentCache } = await import("../src/content-cache.js");
  const app = publicRoutes(
    new ContentCache(async () => {
      throw new Error("db down");
    }),
  );
  for (const path of ["/api/content", "/api/credits"]) {
    const res = await app.request(path);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBeNull();
  }
});
