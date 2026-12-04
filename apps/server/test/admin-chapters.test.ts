import { AdminChapterDetail, AdminChapterSummary, ContentBundle } from "@ek/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client.js";
import { chapters } from "../src/db/schema.js";
import { adminApp } from "./helpers/admin.js";
import { useTestDb } from "./helpers/db.js";
import { makeChapter } from "./helpers/fixtures.js";

let db: Db;
let close: () => Promise<void>;
let t: ReturnType<typeof adminApp>;
beforeEach(async () => {
  ({ db, close } = await useTestDb());
  t = adminApp(db);
});
afterEach(async () => close());

const content = async () => ContentBundle.parse(await (await t.app.request("/api/content")).json());

describe("admin chapters", () => {
  it("lists every chapter with counts", async () => {
    await makeChapter(db, {
      number: 2,
      status: "published",
      words: [{ text: "a" }, { text: "b" }, { text: "c", approved: false }],
    });
    await makeChapter(db, { number: 1, status: "draft" });
    await makeChapter(db, { number: 3, status: "hidden", words: [{ text: "d", audio: false }] });
    const { status, body } = await t.json("GET", "/chapters");
    expect(status).toBe(200);
    const list = AdminChapterSummary.array().parse(body);
    expect(list.map((c) => [c.number, c.status, c.wordCount, c.visibleCount])).toEqual([
      [1, "draft", 0, 0],
      [2, "published", 3, 2],
      [3, "hidden", 1, 0],
    ]);
    expect(list[1]?.coverImageUrl).toMatch(/^\/media\//);
    expect(list[0]?.coverImageUrl).toBeNull();
  });

  it("orders a new chapter by its number, also after renumbering", async () => {
    const { body } = await t.json("POST", "/chapters", { number: 4, title: "Animals" });
    const id = (body as { id: number }).id;
    const sortOf = async () =>
      (await db.select({ s: chapters.sortOrder }).from(chapters).where(eq(chapters.id, id)))[0]?.s;
    expect(await sortOf()).toBe(4);
    await t.json("PATCH", `/chapters/${id}`, { number: 7 });
    expect(await sortOf()).toBe(7);
  });

  it("shows the same cover as children see", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "hidden", approved: false }, { text: "b" }, { text: "c" }],
    });
    const adminCover = async () =>
      AdminChapterSummary.array().parse((await t.json("GET", "/chapters")).body)[0]?.coverImageUrl;
    const childCover = async () => (await content()).chapters[0]?.coverImageUrl;
    expect(await adminCover()).toBe(await childCover());
    // a chosen cover that is no longer visible: children get the first visible word, so does the badge
    await db.update(chapters).set({ coverWordId: ch.words[0]!.id }).where(eq(chapters.id, ch.id));
    t.content.invalidate();
    expect(await adminCover()).toBe(await childCover());
  });

  it("creates a chapter as a draft", async () => {
    const { status, body } = await t.json("POST", "/chapters", { number: 4, title: "  Animals " });
    expect(status).toBe(201);
    expect(AdminChapterSummary.parse(body)).toMatchObject({
      number: 4,
      title: "Animals",
      status: "draft",
      wordCount: 0,
    });
    expect(t.invalidate).toHaveBeenCalled();
  });

  it("refuses a duplicate number", async () => {
    await makeChapter(db, { number: 1 });
    const other = await makeChapter(db, { number: 2 });
    expect(await t.json("POST", "/chapters", { number: 1, title: "X" })).toEqual({
      status: 409,
      body: { error: "number_taken" },
    });
    expect((await t.json("PATCH", `/chapters/${other.id}`, { number: 1 })).body).toEqual({ error: "number_taken" });
  });

  it("validates input", async () => {
    const res = await t.json("POST", "/chapters", { number: 1, title: "" });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: "invalid" });
    expect((await t.call("POST", "/chapters", undefined)).status).toBe(400);
  });

  it("renames a chapter", async () => {
    const ch = await makeChapter(db, { number: 1 });
    const { body } = await t.json("PATCH", `/chapters/${ch.id}`, { title: "Fruit" });
    expect(AdminChapterSummary.parse(body).title).toBe("Fruit");
    expect(t.invalidate).toHaveBeenCalled();
  });

  it("publishes only with two visible words", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }, { text: "dog", approved: false }] });
    expect(await t.json("POST", `/chapters/${ch.id}/status`, { status: "published" })).toEqual({
      status: 409,
      body: { error: "too_few_words" },
    });
    const ch2 = await makeChapter(db, { number: 2, words: [{ text: "a" }, { text: "b" }] });
    const ok = await t.json("POST", `/chapters/${ch2.id}/status`, { status: "published" });
    expect(ok.status).toBe(200);
    expect(AdminChapterSummary.parse(ok.body).status).toBe("published");
    expect((await content()).chapters.map((c) => c.number)).toContain(2);
  });

  it("hides and republishes without deleting", async () => {
    const ch = await makeChapter(db, { number: 1, status: "published", words: [{ text: "a" }, { text: "b" }] });
    expect((await content()).chapters).toHaveLength(1);
    await t.json("POST", `/chapters/${ch.id}/status`, { status: "hidden" });
    expect((await content()).chapters).toHaveLength(0);
    const detail = AdminChapterDetail.parse((await t.json("GET", `/chapters/${ch.id}`)).body);
    expect(detail.words.map((w) => w.text)).toEqual(["a", "b"]);
    await t.json("POST", `/chapters/${ch.id}/status`, { status: "published" });
    expect((await content()).chapters).toHaveLength(1);
  });

  it("sets the cover to a word of the chapter", async () => {
    const ch = await makeChapter(db, { number: 1, status: "published", words: [{ text: "a" }, { text: "b" }] });
    const other = await makeChapter(db, { number: 2, words: [{ text: "x" }] });
    const bad = await t.json("PATCH", `/chapters/${ch.id}`, { coverWordId: other.words[0]?.id });
    expect(bad).toEqual({ status: 400, body: { error: "cover_not_in_chapter" } });
    const second = ch.words[1];
    const ok = await t.json("PATCH", `/chapters/${ch.id}`, { coverWordId: second?.id });
    expect(ok.status).toBe(200);
    const detail = AdminChapterDetail.parse((await t.json("GET", `/chapters/${ch.id}`)).body);
    expect(detail.coverWordId).toBe(second?.id);
    const b = detail.words.find((w) => w.id === second?.id);
    expect((await content()).chapters[0]?.coverImageUrl).toBe(b?.imageUrl);
    expect(detail.coverImageUrl).toBe(b?.imageUrl);
  });

  it("shows words with their media in the chapter detail", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }, { text: "dog", audio: false }] });
    const detail = AdminChapterDetail.parse((await t.json("GET", `/chapters/${ch.id}`)).body);
    expect(detail.words.map((w) => [w.text, w.status, w.imageUrl !== null, w.audioUrl !== null])).toEqual([
      ["cat", "approved", true, true],
      ["dog", "approved", true, false],
    ]);
    expect(detail.words[0]?.image).toEqual({ source: "seed", license: "CC0", author: "Test Author", sourceUrl: null });
  });

  it("deletes a chapter with its words", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "a" }] });
    expect((await t.call("DELETE", `/chapters/${ch.id}`)).status).toBe(204);
    expect((await t.json("GET", `/chapters/${ch.id}`)).status).toBe(404);
    expect(t.invalidate).toHaveBeenCalled();
  });

  it("unknown chapter is 404", async () => {
    expect(await t.json("GET", "/chapters/999")).toEqual({ status: 404, body: { error: "not_found" } });
    expect((await t.json("PATCH", "/chapters/999", { title: "x" })).status).toBe(404);
    expect((await t.json("POST", "/chapters/999/status", { status: "hidden" })).status).toBe(404);
    expect((await t.call("DELETE", "/chapters/999")).status).toBe(404);
    expect((await t.json("GET", "/chapters/abc")).status).toBe(404);
  });
});
