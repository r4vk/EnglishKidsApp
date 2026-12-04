import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asc, eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { type JobDeps, runJob } from "../src/ai/handlers.js";
import type { ImageHit, ImageSource } from "../src/ai/image-source.js";
import type { AiProvider, Meter } from "../src/ai/provider.js";
import { enqueue } from "../src/ai/queue.js";
import type { Db } from "../src/db/client.js";
import { assets, candidates, jobs, words } from "../src/db/schema.js";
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

/** Scores come from the title: "s7" scores 7. "broken" cannot be downloaded. */
function fakes(titles: string[], costPerCall = 0.01) {
  let shade = 0;
  const images: ImageSource = {
    async search() {
      return titles.map((t) => hit(t));
    },
    async download(h) {
      if (h.title === "broken") throw new Error("404");
      return png(shade++ * 7);
    },
  };
  const ai: AiProvider = {
    async scoreImage({ title }, meter) {
      meter.usd += costPerCall;
      return { score: Number(title.replace(/\D/g, "")) || 0, reason: `ocena ${title}` };
    },
    async generateImages(_input, meter) {
      meter.usd += costPerCall;
      return [await png(200), await png(220)];
    },
    async speak(text, meter) {
      meter.usd += costPerCall;
      return new Uint8Array([0xff, 0xfb, ...new TextEncoder().encode(text)]);
    },
  };
  return { images, ai };
}

async function wordWith(opts: { approved?: boolean; image?: boolean; audio?: boolean; text?: string } = {}) {
  const ch = await makeChapter(db, {
    number: 1,
    words: [
      {
        text: opts.text ?? "apple",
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
  type: "find_images" | "generate_image" | "generate_audio",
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
    expect(meter.usd).toBeCloseTo(0.56, 6);
  });
});
