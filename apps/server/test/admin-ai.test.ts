import { AdminWord, AiStatus } from "@ek/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client.js";
import { jobs } from "../src/db/schema.js";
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

const word = async (method: string, path: string, body?: unknown) => {
  const res = await t.json(method, path, body);
  return { status: res.status, word: res.status < 300 ? AdminWord.parse(res.body) : null, body: res.body };
};
const queuedTypes = async () =>
  (await db.select({ type: jobs.type }).from(jobs).where(eq(jobs.status, "queued"))).map((j) => j.type).sort();

describe("admin AI pipeline", () => {
  it("adding an English word queues picture, recording and its Polish, and shows it processing", async () => {
    const ch = await makeChapter(db, { number: 1 });
    const res = await word("POST", `/chapters/${ch.id}/words`, { text: "kiwi" });
    expect(res.word).toMatchObject({ status: "processing" });
    expect(res.word?.jobs).toEqual([
      { type: "find_images", status: "queued", error: null },
      { type: "generate_audio", status: "queued", error: null },
      { type: "translate", status: "queued", error: null },
    ]);
    expect(await queuedTypes()).toEqual(["find_images", "generate_audio", "translate"]);
  });

  it("changing the text queues a new pronunciation and a new image search", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }] });
    await word("PATCH", `/words/${ch.words[0]!.id}`, { aiHint: "zwierzę" });
    expect(await queuedTypes()).toEqual([]);
    const res = await word("PATCH", `/words/${ch.words[0]!.id}`, { text: "kitten" });
    expect(res.word?.status).toBe("processing");
    // The word had no Polish yet, so the AI adds it on the side.
    expect(await queuedTypes()).toEqual(["find_images", "generate_audio", "translate"]);
  });

  it("picture jobs keep an approved word approved, since they only add candidates", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }] });
    t.invalidate.mockClear();
    const res = await word("POST", `/words/${ch.words[0]!.id}/search-images`);
    expect(res.status).toBe(200);
    expect(res.word).toMatchObject({ status: "approved", jobs: [{ type: "find_images", status: "queued" }] });
    await word("POST", `/words/${ch.words[0]!.id}/generate-image`);
    expect(t.invalidate).not.toHaveBeenCalled();
  });

  it("generate-audio on an approved word takes the approval away and invalidates content", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }] });
    t.invalidate.mockClear();
    const res = await word("POST", `/words/${ch.words[0]!.id}/generate-audio`);
    expect(res.word).toMatchObject({ status: "processing", jobs: [{ type: "generate_audio", status: "queued" }] });
    expect(t.invalidate).toHaveBeenCalled();
  });

  it("generate-image and generate-audio queue their job", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat", approved: false }] });
    const id = ch.words[0]!.id;
    expect((await word("POST", `/words/${id}/generate-image`)).status).toBe(200);
    expect((await word("POST", `/words/${id}/generate-audio`)).status).toBe(200);
    expect(await queuedTypes()).toEqual(["generate_audio", "generate_image"]);
    expect((await t.json("POST", "/words/999/generate-image")).status).toBe(404);
  });

  it("retry queues the failed job types again", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat", approved: false, audio: false }] });
    const id = ch.words[0]!.id;
    await db.insert(jobs).values({ type: "generate_audio", wordId: id, status: "failed", error: "OpenAI 500: down" });
    const res = await word("POST", `/words/${id}/retry`);
    expect(res.word).toMatchObject({ status: "processing", jobs: [{ type: "generate_audio", status: "queued" }] });
  });

  it("picture and recording jobs wait for English; retry then only repeats the translation", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: null, textPl: "kot", approved: false }] });
    const id = ch.words[0]!.id;
    for (const path of ["search-images", "generate-image", "generate-audio"]) {
      expect(await t.json("POST", `/words/${id}/${path}`)).toEqual({ status: 409, body: { error: "no_english" } });
    }
    await db.insert(jobs).values([
      { type: "translate", wordId: id, status: "failed", error: "OpenAI 500: down" },
      { type: "generate_audio", wordId: id, status: "failed", error: "old" },
    ]);
    await word("POST", `/words/${id}/retry`);
    expect(await queuedTypes()).toEqual(["translate"]);
  });

  it("retry without failures is 409", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }] });
    expect(await t.json("POST", `/words/${ch.words[0]!.id}/retry`)).toEqual({
      status: 409,
      body: { error: "nothing_to_retry" },
    });
  });

  it("the word shows a failed job with its error", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat", approved: false, audio: false }] });
    const id = ch.words[0]!.id;
    await db.insert(jobs).values({ type: "generate_audio", wordId: id, status: "failed", error: "OpenAI 500: down" });
    const detail = await t.json("GET", `/chapters/${ch.id}`);
    const w = (detail.body as { words: unknown[] }).words.map((x) => AdminWord.parse(x))[0];
    expect(w?.jobs).toEqual([{ type: "generate_audio", status: "failed", error: "OpenAI 500: down" }]);
  });

  it("GET /ai reports provider, spending, budget and queue counts", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "cat" }] });
    await db.insert(jobs).values([
      { type: "find_images", wordId: ch.words[0]!.id, status: "done", costUsd: "1.25" },
      { type: "generate_audio", wordId: ch.words[0]!.id, status: "queued" },
    ]);
    const res = await t.json("GET", "/ai");
    expect(AiStatus.parse(res.body)).toEqual({
      provider: "mock",
      spentUsd: 1.25,
      budgetUsd: 5,
      exhausted: false,
      queued: 1,
      running: 0,
      failed: 0,
    });
  });

  it("exhausted is true when spending reaches the budget", async () => {
    t = adminApp(db, { monthlyBudgetUsd: 1 });
    await db.insert(jobs).values({ type: "find_images", wordId: null, status: "done", costUsd: "1" });
    expect(AiStatus.parse((await t.json("GET", "/ai")).body).exhausted).toBe(true);
  });
});
