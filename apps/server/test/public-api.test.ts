import { ChapterWordsResponse, Credit, PublicChapter } from "@ek/shared";
import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { Db } from "../src/db/client.js";
import { chapters } from "../src/db/schema.js";
import { useTestDb } from "./helpers/db.js";
import { makeAsset, makeChapter } from "./helpers/fixtures.js";

const chaptersOf = async (app: Hono) => PublicChapter.array().parse(await (await app.request("/api/chapters")).json());
const wordsOf = async (app: Hono, id: number) =>
  ChapterWordsResponse.parse(await (await app.request(`/api/chapters/${id}/words`)).json());

describe("public api", () => {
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
    const body = await chaptersOf(app);
    expect(body.map((c) => c.number)).toEqual([1]);
    expect(body[0]).toMatchObject({
      title: "Chapter 1",
      wordCount: 2,
      coverImageUrl: expect.stringMatching(/^\/media\//),
    });
  });

  it("orders chapters by sort order then number", async () => {
    await makeChapter(db, { number: 2, status: "published", words: [{ text: "a" }, { text: "b" }] });
    await makeChapter(db, { number: 1, status: "published", words: [{ text: "c" }, { text: "d" }] });
    expect((await chaptersOf(app)).map((c) => c.number)).toEqual([1, 2]);
  });

  it("hides chapter with fewer than 2 visible words", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "cat" }, { text: "dog", approved: false }],
    });
    expect(await chaptersOf(app)).toEqual([]);
    expect((await app.request(`/api/chapters/${ch.id}/words`)).status).toBe(404);
  });

  it("skips approved word missing an asset", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "cat" }, { text: "dog" }, { text: "fox", audio: false }, { text: "owl", image: false }],
    });
    expect((await wordsOf(app, ch.id)).words.map((w) => w.text)).toEqual(["cat", "dog"]);
    expect((await chaptersOf(app))[0]?.wordCount).toBe(2);
  });

  it("returns 404 for draft chapter words and unknown ids", async () => {
    const ch = await makeChapter(db, { number: 1, status: "draft", words: [{ text: "a" }, { text: "b" }] });
    expect((await app.request(`/api/chapters/${ch.id}/words`)).status).toBe(404);
    expect((await app.request("/api/chapters/999999/words")).status).toBe(404);
    expect((await app.request("/api/chapters/abc/words")).status).toBe(404);
  });

  it("uses the chosen cover word when it is visible", async () => {
    const ch = await makeChapter(db, { number: 1, status: "published", words: [{ text: "cat" }, { text: "dog" }] });
    const { words: list } = await wordsOf(app, ch.id);
    await db.update(chapters).set({ coverWordId: ch.words[1]!.id }).where(eq(chapters.id, ch.id));
    expect((await chaptersOf(app))[0]?.coverImageUrl).toBe(list[1]?.imageUrl);
  });

  it("returns extras from other visible chapters only", async () => {
    const a = await makeChapter(db, { number: 1, status: "published", words: [{ text: "cat" }, { text: "dog" }] });
    await makeChapter(db, { number: 2, status: "published", words: [{ text: "apple" }, { text: "pear" }] });
    await makeChapter(db, { number: 3, status: "draft", words: [{ text: "x" }, { text: "y" }] });
    expect((await wordsOf(app, a.id)).extras.map((w) => w.text).sort()).toEqual(["apple", "pear"]);
  });

  it("preserves word text", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "ice cream" }, { text: "o'clock" }, { text: "T-shirt" }],
    });
    expect((await wordsOf(app, ch.id)).words.map((w) => w.text)).toEqual(["ice cream", "o'clock", "T-shirt"]);
  });

  it("sets public cache header", async () => {
    expect((await app.request("/api/chapters")).headers.get("cache-control")).toBe("public, max-age=60");
  });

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
