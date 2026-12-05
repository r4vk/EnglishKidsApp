import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asc, eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { type JobDeps, meaningHint, runJob } from "../src/ai/handlers.js";
import type { ImageHit, ImageSource } from "../src/ai/image-source.js";
import { AiError, type AiProvider, type Depiction, type Meter } from "../src/ai/provider.js";
import { enqueue } from "../src/ai/queue.js";
import type { Db } from "../src/db/client.js";
import { assets, candidates, chapters, jobs, words } from "../src/db/schema.js";
import { useTestDb } from "./helpers/db.js";
import { makeChapter } from "./helpers/fixtures.js";

let db: Db;
let close: () => Promise<void>;
let mediaDir: string;

beforeEach(async () => {
  if (close) await close();
  ({ db, close } = await useTestDb());
  mediaDir = await mkdtemp(join(tmpdir(), "ek-handlers-"));
});
afterAll(async () => {
  await close?.();
  await rm(mediaDir, { recursive: true, force: true });
});

const png = (r: number) =>
  sharp({ create: { width: 16, height: 16, channels: 3, background: { r, g: 10, b: 10 } } })
    .png()
    .toBuffer()
    .then((b) => new Uint8Array(b));

const hit = (title: string, extra: Partial<ImageHit> = {}): ImageHit => ({
  source: "openverse",
  title,
  thumbUrl: `https://img/${title}`,
  sourceUrl: `https://landing/${title}`,
  license: "CC BY 4.0",
  author: `author of ${title}`,
  attribution: `${title} by someone`,
  ...extra,
});

/**
 * Scores come from the title: "s7" scores 7. "broken" cannot be downloaded.
 * Translation answers `translations[text]`, else "<text>-en"/"<text>-pl".
 */
function fakes(
  titles: string[],
  costPerCall = 0.01,
  translations: Record<string, string> = {},
  depictions: Record<string, Depiction> = {},
) {
  const hints: (string | null)[] = [];
  const queries: string[] = [];
  const scenes: { scored: string[]; drawn: string[]; asked: (string | null)[] } = { scored: [], drawn: [], asked: [] };
  let shade = 0;
  const images: ImageSource = {
    async search(query) {
      queries.push(query);
      return titles.map((t) => hit(t));
    },
    async download(h) {
      if (h.title === "broken") throw new Error("404");
      return png(shade++ * 7);
    },
  };
  const ai: AiProvider = {
    async depict({ word, hint }, meter) {
      meter.usd += costPerCall;
      scenes.asked.push(hint);
      return depictions[word] ?? { query: word, scene: `a ${word}` };
    },
    async scoreImage({ title, hint, scene }, meter) {
      meter.usd += costPerCall;
      hints.push(hint);
      scenes.scored.push(scene);
      return { score: Number(title.replace(/\D/g, "")) || 0, reason: `ocena ${title}` };
    },
    async generateImages({ scene }, meter) {
      meter.usd += costPerCall;
      scenes.drawn.push(scene);
      return [await png(200), await png(220)];
    },
    async speak(text, meter) {
      meter.usd += costPerCall;
      return new Uint8Array([0xff, 0xfb, ...new TextEncoder().encode(text)]);
    },
    async translate({ text, from }, meter) {
      meter.usd += costPerCall;
      return translations[text] ?? `${text}-${from === "pl" ? "en" : "pl"}`;
    },
  };
  return { images, ai, hints, queries, scenes };
}

async function wordWith(
  opts: { approved?: boolean; image?: boolean; audio?: boolean; text?: string | null; textPl?: string } = {},
) {
  const ch = await makeChapter(db, {
    number: 1,
    words: [
      {
        text: opts.text === undefined ? "apple" : opts.text,
        textPl: opts.textPl ?? null,
        approved: opts.approved ?? false,
        image: opts.image ?? false,
        audio: opts.audio ?? false,
      },
    ],
  });
  return ch.words[0]!;
}

async function run(
  deps: Omit<JobDeps, "db" | "mediaDir">,
  type: "find_images" | "generate_image" | "generate_audio" | "translate",
  wordId: number | null,
  meter: Meter = { usd: 0 },
) {
  await runJob({ db, mediaDir, ...deps }, { id: 1, type, wordId, attempts: 1 }, meter);
  return meter;
}

const wordRow = async (id: number) => (await db.select().from(words).where(eq(words.id, id)))[0]!;
const candidateRows = (wordId: number) =>
  db
    .select({ rank: candidates.rank, score: candidates.score, reason: candidates.reason, assetId: candidates.assetId })
    .from(candidates)
    .where(eq(candidates.wordId, wordId))
    .orderBy(asc(candidates.rank));

describe("find_images", () => {
  it("find_images keeps the best four above the threshold in score order", async () => {
    const w = await wordWith();
    await run(fakes(["s5", "s7", "s9", "s6", "s10", "s8", "s2"]), "find_images", w.id);
    const rows = await candidateRows(w.id);
    expect(rows.map((r) => [r.rank, r.score, r.reason])).toEqual([
      [0, 10, "ocena s10"],
      [1, 9, "ocena s9"],
      [2, 8, "ocena s8"],
      [3, 7, "ocena s7"],
    ]);
  });

  it("find_images pre-selects the best picture for a word without one", async () => {
    const w = await wordWith();
    await run(fakes(["s7", "s9"]), "find_images", w.id);
    const [best] = await candidateRows(w.id);
    expect((await wordRow(w.id)).imageAssetId).toBe(best!.assetId);
  });

  it("find_images replaces old candidates", async () => {
    const w = await wordWith();
    await run(fakes(["s7", "s8"]), "find_images", w.id);
    await run(fakes(["s9"]), "find_images", w.id);
    expect((await candidateRows(w.id)).map((r) => r.score)).toEqual([9]);
  });

  it("a new search keeps the AI-generated candidates", async () => {
    const w = await wordWith();
    await run(fakes(["s7"]), "find_images", w.id);
    await run(fakes([]), "generate_image", w.id);
    await run(fakes(["s9"]), "find_images", w.id);
    const rows = await candidateRows(w.id);
    expect(rows.map((r) => r.reason)).toEqual(["Wygenerowany przez AI", "Wygenerowany przez AI", "ocena s9"]);
    expect(new Set(rows.map((r) => r.rank)).size).toBe(3);
  });

  it("find_images skips a hit whose download fails", async () => {
    const w = await wordWith();
    await run(fakes(["broken", "s8"]), "find_images", w.id);
    expect((await candidateRows(w.id)).map((r) => r.score)).toEqual([8]);
  });

  it("find_images with nothing above the threshold queues generate_image", async () => {
    const w = await wordWith();
    await run(fakes(["s5", "s1"]), "find_images", w.id);
    expect(await candidateRows(w.id)).toEqual([]);
    const queued = await db.select({ type: jobs.type, status: jobs.status }).from(jobs);
    expect(queued).toEqual([{ type: "generate_image", status: "queued" }]);
  });

  it("find_images discards results for text that changed meanwhile", async () => {
    const w = await wordWith({ text: "bta" });
    const { ai, images } = fakes(["s9"]);
    const slow: ImageSource = {
      ...images,
      async search(q) {
        await db.update(words).set({ text: "bat" }).where(eq(words.id, w.id));
        return images.search(q);
      },
    };
    await run({ ai, images: slow }, "find_images", w.id);
    expect(await candidateRows(w.id)).toEqual([]);
    expect((await wordRow(w.id)).imageAssetId).toBeNull();
    expect(await db.select().from(jobs)).toEqual([]);
  });

  it("find_images stores licence, author and source of each candidate", async () => {
    const w = await wordWith();
    await run(fakes(["s8"]), "find_images", w.id);
    const [c] = await candidateRows(w.id);
    const [a] = await db.select().from(assets).where(eq(assets.id, c!.assetId));
    expect(a).toMatchObject({
      kind: "image",
      source: "openverse",
      mime: "image/webp",
      license: "CC BY 4.0",
      author: "author of s8",
      sourceUrl: "https://landing/s8",
      attributionText: "s8 by someone",
    });
    expect(a!.fileName).toMatch(/^[0-9a-f]{64}\.webp$/);
  });
});

describe("generate_image and generate_audio", () => {
  it("generate_image adds two AI candidates with the AI attribution", async () => {
    const w = await wordWith();
    await run(fakes(["s8"]), "find_images", w.id);
    await run(fakes([]), "generate_image", w.id);
    const rows = await candidateRows(w.id);
    expect(rows.map((r) => [r.rank, r.reason])).toEqual([
      [0, "ocena s8"],
      [1, "Wygenerowany przez AI"],
      [2, "Wygenerowany przez AI"],
    ]);
    const generated = await db.select().from(assets).where(eq(assets.source, "generated"));
    expect(generated).toHaveLength(2);
    expect(generated[0]).toMatchObject({ license: null, attributionText: "Ilustracja wygenerowana przez AI (OpenAI)" });
  });

  it("generate_audio sets the recording", async () => {
    const w = await wordWith({ image: true });
    await run(fakes([]), "generate_audio", w.id);
    const row = await wordRow(w.id);
    const [a] = await db.select().from(assets).where(eq(assets.id, row.audioAssetId!));
    expect(a).toMatchObject({ kind: "audio", source: "tts", mime: "audio/mpeg" });
    expect(row.status).toBe("needs_review");
  });

  it("generate_audio discards a recording of text that changed meanwhile", async () => {
    const w = await wordWith();
    const { ai, images } = fakes([]);
    const slow: AiProvider = {
      ...ai,
      async speak(text, meter) {
        await db.update(words).set({ text: "pear" }).where(eq(words.id, w.id));
        return ai.speak(text, meter);
      },
    };
    await run({ ai: slow, images }, "generate_audio", w.id);
    expect((await wordRow(w.id)).audioAssetId).toBeNull();
  });

  it("jobs never change the picture or recording of an approved word", async () => {
    const w = await wordWith({ approved: true, image: true, audio: true });
    await run(fakes(["s9"]), "find_images", w.id);
    await run(fakes([]), "generate_image", w.id);
    await run(fakes([]), "generate_audio", w.id);
    const row = await wordRow(w.id);
    expect(row).toMatchObject({ imageAssetId: w.imageAssetId, audioAssetId: w.audioAssetId, status: "approved" });
    expect(await candidateRows(w.id)).toHaveLength(3);
  });

  it("a job for a deleted word finishes without error", async () => {
    const w = await wordWith();
    await enqueue(db, "find_images", w.id);
    await db.delete(words).where(eq(words.id, w.id));
    await expect(run(fakes(["s9"]), "find_images", w.id)).resolves.toBeDefined();
    await expect(run(fakes(["s9"]), "generate_audio", null)).resolves.toBeDefined();
  });

  it("the meter adds up the provider costs", async () => {
    const w = await wordWith();
    const meter = await run(fakes(["s7", "s8", "s9"], 0.02), "find_images", w.id, { usd: 0.5 });
    expect(meter.usd).toBeCloseTo(0.58, 6); // the picture idea, then three scores
  });
});

const queuedTypes = async (wordId: number) =>
  (await db.select({ type: jobs.type }).from(jobs).where(eq(jobs.wordId, wordId))).map((j) => j.type).sort();

describe("translate", () => {
  it("translate PL→EN fills text and queues find_images and generate_audio", async () => {
    const w = await wordWith({ text: null, textPl: "kot" });
    const meter = await run(fakes([], 0.01, { kot: "cat" }), "translate", w.id);
    expect(await wordRow(w.id)).toMatchObject({ text: "cat", textPl: "kot" });
    expect(await queuedTypes(w.id)).toEqual(["find_images", "generate_audio"]);
    expect(meter.usd).toBeCloseTo(0.01);
  });

  it("translate EN→PL fills text_pl and queues nothing", async () => {
    const w = await wordWith({ text: "cat" });
    await run(fakes([], 0.01, { cat: "kot" }), "translate", w.id);
    expect(await wordRow(w.id)).toMatchObject({ text: "cat", textPl: "kot" });
    expect(await queuedTypes(w.id)).toEqual([]);
  });

  it("translate result is dropped when the admin changed text_pl meanwhile", async () => {
    const w = await wordWith({ text: null, textPl: "kot" });
    const slow = fakes([]);
    const translate = slow.ai.translate;
    slow.ai.translate = async (input, meter) => {
      await db.update(words).set({ textPl: "pies" }).where(eq(words.id, w.id));
      return translate(input, meter);
    };
    await run(slow, "translate", w.id);
    expect(await wordRow(w.id)).toMatchObject({ text: null, textPl: "pies" });
    expect(await queuedTypes(w.id)).toEqual([]);
  });

  it("translate result is dropped when the admin typed English meanwhile", async () => {
    const w = await wordWith({ text: null, textPl: "kot" });
    const slow = fakes([]);
    const translate = slow.ai.translate;
    slow.ai.translate = async (input, meter) => {
      await db.update(words).set({ text: "kitten" }).where(eq(words.id, w.id));
      return translate(input, meter);
    };
    await run(slow, "translate", w.id);
    expect((await wordRow(w.id)).text).toBe("kitten");
    expect(await queuedTypes(w.id)).toEqual([]);
  });

  it("translate rejects an empty, multi-line or over-40-character answer with AiError", async () => {
    for (const bad of ["  ", "cat\ndog", "x".repeat(41)]) {
      const w = await wordWith({ text: null, textPl: `kot${bad.length}` });
      await expect(run(fakes([], 0, { [`kot${bad.length}`]: bad }), "translate", w.id)).rejects.toThrow(AiError);
      expect((await wordRow(w.id)).text).toBeNull();
      await db.delete(words).where(eq(words.id, w.id));
      await db.delete(chapters);
    }
  });

  it("translate does nothing when both languages are already there", async () => {
    const w = await wordWith({ text: "cat", textPl: "kot" });
    const meter = await run(fakes([], 0.01), "translate", w.id);
    expect(meter.usd).toBe(0);
    expect(await wordRow(w.id)).toMatchObject({ text: "cat", textPl: "kot" });
  });

  it("find_images, generate_image and generate_audio do nothing for a word without English text", async () => {
    const w = await wordWith({ text: null, textPl: "kot" });
    for (const type of ["find_images", "generate_image", "generate_audio"] as const) {
      const meter = await run(fakes(["s9"], 0.01), type, w.id);
      expect(meter.usd).toBe(0);
    }
    expect(await wordRow(w.id)).toMatchObject({ imageAssetId: null, audioAssetId: null });
  });

  it("find_images passes the Polish word as meaning hint to scoreImage", async () => {
    const w = await wordWith({ text: "bat", textPl: "nietoperz" });
    const f = fakes(["s9"]);
    await run(f, "find_images", w.id);
    expect(f.hints).toEqual(["po polsku: nietoperz"]);
  });

  it("find_images searches for what shows the word and judges pictures against that scene (adjectives)", async () => {
    const w = await wordWith({ text: "old", textPl: "stary" });
    const old = { query: "old man walking stick", scene: "a very old grandpa with a walking stick" };
    const f = fakes(["s9", "s7"], 0.01, {}, { old });
    await run(f, "find_images", w.id);
    expect(f.scenes.asked).toEqual(["po polsku: stary"]);
    expect(f.queries).toEqual(["old man walking stick"]);
    expect(f.scenes.scored).toEqual([old.scene, old.scene]);
  });

  it("generate_image draws the scene that shows the word", async () => {
    const w = await wordWith({ text: "big", textPl: "duży" });
    const big = { query: "big elephant", scene: "a big elephant next to a tiny mouse" };
    const f = fakes([], 0.01, {}, { big });
    await run(f, "generate_image", w.id);
    expect(f.scenes.drawn).toEqual([big.scene]);
  });

  it("meaningHint joins Polish and the admin's hint", () => {
    expect(meaningHint({ textPl: "nietoperz", aiHint: "zwierzę" })).toBe("po polsku: nietoperz; zwierzę");
    expect(meaningHint({ textPl: "nietoperz", aiHint: null })).toBe("po polsku: nietoperz");
    expect(meaningHint({ textPl: null, aiHint: "zwierzę" })).toBe("zwierzę");
    expect(meaningHint({ textPl: null, aiHint: null })).toBeNull();
  });
});
