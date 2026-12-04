import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client.js";
import { words } from "../src/db/schema.js";
import { setWordAssets } from "../src/word-assets.js";
import { useTestDb } from "./helpers/db.js";
import { makeAsset, makeChapter } from "./helpers/fixtures.js";

let db: Db;
let close: () => Promise<void>;
beforeEach(async () => {
  if (close) await close();
  ({ db, close } = await useTestDb());
});
afterAll(async () => close?.());

const row = async (id: number) => (await db.select().from(words).where(eq(words.id, id)))[0]!;

describe("setWordAssets", () => {
  it("a picture write does not touch the recording column (no read-then-write race)", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "apple", approved: false, image: false }] });
    const id = ch.words[0]!.id;
    const pic = await makeAsset(db, "image");
    // Fires only if audio_asset_id is in the UPDATE's SET list: rewriting a value read earlier would undo
    // a recording the admin set in the meantime.
    await db.execute(sql`CREATE OR REPLACE FUNCTION ek_test_forbid() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'audio column rewritten'; END $$`);
    await db.execute(sql`CREATE TRIGGER ek_test_audio BEFORE UPDATE OF audio_asset_id ON words
      FOR EACH ROW EXECUTE FUNCTION ek_test_forbid()`);
    try {
      await setWordAssets(db, id, { imageAssetId: pic.id });
    } finally {
      await db.execute(sql`DROP TRIGGER ek_test_audio ON words`);
    }
    expect(await row(id)).toMatchObject({ imageAssetId: pic.id, status: "needs_review" });
  });

  it("a worker write to an approved word changes nothing", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "apple" }] });
    const before = ch.words[0]!;
    const pic = await makeAsset(db, "image");
    expect(await setWordAssets(db, before.id, { imageAssetId: pic.id }, { onlyIfNotApproved: true })).toBeNull();
    expect(await row(before.id)).toMatchObject({ imageAssetId: before.imageAssetId, status: "approved" });
  });

  it("status follows what the word has after the change", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "apple" }] });
    const id = ch.words[0]!.id;
    await setWordAssets(db, id, { audioAssetId: null });
    expect((await row(id)).status).toBe("pending");
  });
});

describe("worker writes are compare-and-set", () => {
  it("a worker picture never replaces one the admin set after the worker looked", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "apple", approved: false }] });
    const w = ch.words[0]!;
    const workerPic = await makeAsset(db, "image");
    const res = await setWordAssets(
      db,
      w.id,
      { imageAssetId: workerPic.id },
      { onlyIfNotApproved: true, onlyIfEmpty: "image" },
    );
    expect(res).toBeNull();
    expect((await row(w.id)).imageAssetId).toBe(w.imageAssetId);
  });

  it("a worker write for text that changed meanwhile is dropped", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "pear", approved: false, audio: false }] });
    const w = ch.words[0]!;
    const rec = await makeAsset(db, "audio");
    const res = await setWordAssets(
      db,
      w.id,
      { audioAssetId: rec.id },
      { onlyIfNotApproved: true, expectText: "apple" },
    );
    expect(res).toBeNull();
    expect((await row(w.id)).audioAssetId).toBeNull();
  });
});
