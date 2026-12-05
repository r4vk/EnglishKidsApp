import { AdminChapterDetail, AdminWord, ContentBundle } from "@ek/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client.js";
import { candidates, chapters, jobs, words } from "../src/db/schema.js";
import { adminApp } from "./helpers/admin.js";
import { useTestDb } from "./helpers/db.js";
import { makeAsset, makeChapter } from "./helpers/fixtures.js";

let db: Db;
let close: () => Promise<void>;
let t: ReturnType<typeof adminApp>;
beforeEach(async () => {
  ({ db, close } = await useTestDb());
  t = adminApp(db);
});
afterEach(async () => close());

const content = async () => ContentBundle.parse(await (await t.app.request("/api/content")).json());
const word = async (method: string, path: string, body?: unknown) => {
  const res = await t.json(method, path, body);
  return { status: res.status, word: res.status < 300 ? AdminWord.parse(res.body) : null, body: res.body };
};

describe("admin words", () => {
  it("adds a word at the end and starts the AI pipeline", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }, { text: "dog" }] });
    const res = await word("POST", `/chapters/${ch.id}/words`, { text: " bird ", aiHint: "" });
    expect(res.status).toBe(201);
    expect(res.word).toMatchObject({
      text: "bird",
      aiHint: null,
      status: "processing",
      sortOrder: 2,
      imageUrl: null,
      audioUrl: null,
      image: null,
      candidates: [],
    });
    expect(t.invalidate).toHaveBeenCalled();
    expect((await t.json("POST", "/chapters/999/words", { text: "x" })).status).toBe(404);
    expect((await t.json("POST", `/chapters/${ch.id}/words`, { text: "" })).status).toBe(400);
  });

  it("editing the text hides the word from children until approved again", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "cat" }, { text: "dog" }, { text: "bird" }],
    });
    const [cat, dog] = ch.words;
    const res = await word("PATCH", `/words/${dog?.id}`, { text: "dog2" });
    expect(res.word).toMatchObject({ text: "dog2", status: "processing", audioUrl: null });
    expect(res.word?.imageUrl).toMatch(/^\/media\//);
    expect((await content()).chapters[0]?.words.map((w) => w.text)).toEqual(["cat", "bird"]);
    await word("PATCH", `/words/${cat?.id}`, { text: "kitten" });
    expect((await content()).chapters).toHaveLength(0);
  });

  it("editing only the hint keeps the approval", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "bat" }] });
    const res = await word("PATCH", `/words/${ch.words[0]?.id}`, { aiHint: "zwierzę" });
    expect(res.word).toMatchObject({ aiHint: "zwierzę", status: "approved" });
    const same = await word("PATCH", `/words/${ch.words[0]?.id}`, { text: "bat" });
    expect(same.word?.status).toBe("approved");
  });

  it("moves a word up and down within its chapter", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "a" }, { text: "b" }, { text: "c" }] });
    const [a, , c] = ch.words;
    const texts = (body: unknown) =>
      AdminWord.array()
        .parse(body)
        .map((w) => w.text);
    expect(texts((await t.json("POST", `/words/${c?.id}/move`, { direction: "up" })).body)).toEqual(["a", "c", "b"]);
    const top = await t.json("POST", `/words/${a?.id}/move`, { direction: "up" });
    expect(top.status).toBe(200);
    expect(texts(top.body)).toEqual(["a", "c", "b"]);
    expect(texts((await t.json("POST", `/words/${a?.id}/move`, { direction: "down" })).body)).toEqual(["c", "a", "b"]);
    expect((await t.json("POST", `/words/${a?.id}/move`, { direction: "left" })).status).toBe(400);
  });

  it("moves a word to the end of another chapter, keeping its picture, recording and approval", async () => {
    const from = await makeChapter(db, { number: 1, words: [{ text: "a" }, { text: "pencil" }] });
    const to = await makeChapter(db, { number: 2, words: [{ text: "b" }] });
    const pencil = from.words[1]!;
    await db.update(chapters).set({ coverWordId: pencil.id }).where(eq(chapters.id, from.id));
    const res = await t.json("POST", `/words/${pencil.id}/chapter`, { chapterId: to.id });
    expect(res.status).toBe(200);
    const left = AdminChapterDetail.parse(res.body);
    expect(left.id).toBe(from.id);
    expect(left.words.map((w) => w.text)).toEqual(["a"]);
    expect(left.coverWordId).toBeNull(); // the cover went with the word
    const [moved] = await db.select().from(words).where(eq(words.id, pencil.id));
    expect(moved).toMatchObject({ chapterId: to.id, sortOrder: 1, status: "approved" });
    expect(moved?.imageAssetId).not.toBeNull();
    expect(moved?.audioAssetId).not.toBeNull();
    expect(t.invalidate).toHaveBeenCalled();
  });

  it("moving a word to a missing chapter is 404, and to its own chapter changes nothing", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "a" }, { text: "b" }] });
    const a = ch.words[0]!;
    expect((await t.json("POST", `/words/${a.id}/chapter`, { chapterId: 999 })).status).toBe(404);
    expect((await t.json("POST", `/words/${a.id}/chapter`, { chapterId: "x" })).status).toBe(400);
    const same = await t.json("POST", `/words/${a.id}/chapter`, { chapterId: ch.id });
    expect(same.status).toBe(200);
    expect(AdminChapterDetail.parse(same.body).words.map((w) => [w.text, w.sortOrder])).toEqual([
      ["a", 0],
      ["b", 1],
    ]);
    expect((await t.json("POST", "/words/999/chapter", { chapterId: ch.id })).status).toBe(404);
  });

  it("approves only a complete word", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      words: [
        { text: "a", audio: false },
        { text: "b", approved: false },
      ],
    });
    const [a, b] = ch.words;
    expect(await t.json("POST", `/words/${a?.id}/approve`)).toEqual({ status: 409, body: { error: "incomplete" } });
    const res = await word("POST", `/words/${b?.id}/approve`);
    expect(res.word?.status).toBe("approved");
    expect(t.invalidate).toHaveBeenCalled();
  });

  it("a word without English cannot be approved, even with its own picture and recording", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: null, textPl: "kot", approved: false }] });
    expect(await t.json("POST", `/words/${ch.words[0]?.id}/approve`)).toEqual({
      status: 409,
      body: { error: "no_english" },
    });
  });

  it("selecting a candidate sets the picture and asks for review", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "a" }, { text: "b" }] });
    const [a, b] = ch.words;
    const pic = await makeAsset(db, "image");
    const [cand] = await db
      .insert(candidates)
      .values({ wordId: a!.id, assetId: pic.id, score: 8, rank: 1 })
      .returning();
    const res = await word("POST", `/words/${a?.id}/candidates/${cand?.id}/select`);
    expect(res.word).toMatchObject({ imageUrl: `/media/${pic.fileName}`, status: "needs_review" });
    expect((await t.json("POST", `/words/${b?.id}/candidates/${cand?.id}/select`)).status).toBe(404);
  });

  it("lists candidates by rank", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "a" }] });
    const id = ch.words[0]!.id;
    const [p1, p2] = [await makeAsset(db, "image"), await makeAsset(db, "image")];
    await db.insert(candidates).values([
      { wordId: id, assetId: p2.id, score: 5, rank: 2, reason: "ok" },
      { wordId: id, assetId: p1.id, score: 9, rank: 1, reason: "best" },
    ]);
    const detail = AdminChapterDetail.parse((await t.json("GET", `/chapters/${ch.id}`)).body);
    expect(detail.words[0]?.candidates.map((c) => c.reason)).toEqual(["best", "ok"]);
  });

  it("deletes a word and clears it as the cover", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "a" }, { text: "b" }] });
    await t.json("PATCH", `/chapters/${ch.id}`, { coverWordId: ch.words[1]?.id });
    expect((await t.call("DELETE", `/words/${ch.words[1]?.id}`)).status).toBe(204);
    const [row] = await db.select().from(chapters).where(eq(chapters.id, ch.id));
    expect(row?.coverWordId).toBeNull();
    expect((await t.call("DELETE", `/words/${ch.words[1]?.id}`)).status).toBe(404);
    expect(t.invalidate).toHaveBeenCalled();
  });

  it("unknown word is 404", async () => {
    expect((await t.json("PATCH", "/words/999", { text: "x" })).status).toBe(404);
    expect((await t.json("POST", "/words/999/approve")).status).toBe(404);
    expect((await t.json("POST", "/words/999/move", { direction: "up" })).status).toBe(404);
  });

  const jobTypes = async (wordId: number) =>
    (await db.select({ type: jobs.type }).from(jobs).where(eq(jobs.wordId, wordId))).map((j) => j.type).sort();
  const detailOf = (body: unknown) => AdminChapterDetail.parse(body);

  it("batch adds rows in order at the end of the chapter, with jobs per row", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }] });
    const res = await t.json("POST", `/chapters/${ch.id}/words/batch`, {
      rows: [{ pl: " piórnik " }, { en: "ruler" }, { pl: "nożyczki", en: "scissors" }],
    });
    expect(res.status).toBe(201);
    const added = detailOf(res.body).words.slice(1);
    expect(added.map((w) => [w.text, w.textPl, w.sortOrder])).toEqual([
      [null, "piórnik", 1],
      ["ruler", null, 2],
      ["scissors", "nożyczki", 3],
    ]);
    expect(added.map((w) => w.status)).toEqual(["processing", "processing", "processing"]);
    expect(await jobTypes(added[0]!.id)).toEqual(["translate"]);
    expect(await jobTypes(added[1]!.id)).toEqual(["find_images", "generate_audio", "translate"]);
    expect(await jobTypes(added[2]!.id)).toEqual(["find_images", "generate_audio"]);
    expect(t.invalidate).toHaveBeenCalled();
  });

  it("batch rejects an empty row, a 41-character word and 101 rows with 400 and adds nothing", async () => {
    const ch = await makeChapter(db, { number: 1 });
    const path = `/chapters/${ch.id}/words/batch`;
    expect((await t.json("POST", path, { rows: [{ pl: "kot" }, { pl: " ", en: "" }] })).status).toBe(400);
    expect((await t.json("POST", path, { rows: [{ en: "x".repeat(41) }] })).status).toBe(400);
    expect((await t.json("POST", path, { rows: Array.from({ length: 101 }, () => ({ pl: "kot" })) })).status).toBe(400);
    expect((await t.json("POST", path, { rows: [] })).status).toBe(400);
    expect(await db.select().from(words)).toHaveLength(0);
  });

  it("batch for a missing chapter is 404", async () => {
    expect((await t.json("POST", "/chapters/999/words/batch", { rows: [{ pl: "kot" }] })).status).toBe(404);
  });

  it("PATCH textPl alone keeps approval and queues nothing when English exists", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }] });
    const res = await word("PATCH", `/words/${ch.words[0]?.id}`, { textPl: "kotek" });
    expect(res.word).toMatchObject({ text: "cat", textPl: "kotek", status: "approved" });
    expect(await jobTypes(ch.words[0]!.id)).toEqual([]);
  });

  it("PATCH textPl on a word without English queues translate again", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: null, textPl: "kot", approved: false }] });
    const res = await word("PATCH", `/words/${ch.words[0]?.id}`, { textPl: "pies" });
    expect(res.word).toMatchObject({ text: null, textPl: "pies", status: "processing" });
    expect(await jobTypes(ch.words[0]!.id)).toEqual(["translate"]);
  });

  it("PATCH cannot remove the Polish word of a word without English", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: null, textPl: "kot", approved: false }] });
    expect((await t.json("PATCH", `/words/${ch.words[0]?.id}`, { textPl: "" })).status).toBe(400);
  });

  it("PATCH text on a word that had only Polish queues find_images and generate_audio", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      words: [{ text: null, textPl: "kot", approved: false, image: false, audio: false }],
    });
    const res = await word("PATCH", `/words/${ch.words[0]?.id}`, { text: "cat" });
    expect(res.word).toMatchObject({ text: "cat", textPl: "kot", status: "processing" });
    expect(await jobTypes(ch.words[0]!.id)).toEqual(["find_images", "generate_audio"]);
  });

  it("POST word with only textPl queues translate", async () => {
    const ch = await makeChapter(db, { number: 1 });
    const res = await word("POST", `/chapters/${ch.id}/words`, { textPl: "kot" });
    expect(res.status).toBe(201);
    expect(res.word).toMatchObject({ text: null, textPl: "kot", status: "processing" });
    expect(await jobTypes(res.word!.id)).toEqual(["translate"]);
    expect((await t.json("POST", `/chapters/${ch.id}/words`, { text: "", textPl: " " })).status).toBe(400);
  });
});
