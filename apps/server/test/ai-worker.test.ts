import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { mockProvider } from "../src/ai/mock-provider.js";
import { AiError, type AiProvider } from "../src/ai/provider.js";
import { BACKOFF_MS, enqueue, refreshWordStatus, wordJobs } from "../src/ai/queue.js";
import { seedImageSource } from "../src/ai/seed-source.js";
import { runWorker, type WorkerDeps, workerTick } from "../src/ai/worker-loop.js";
import type { Db } from "../src/db/client.js";
import { jobs, words } from "../src/db/schema.js";
import { useTestDb } from "./helpers/db.js";
import { makeChapter } from "./helpers/fixtures.js";

let db: Db;
let close: () => Promise<void>;
let mediaDir: string;

beforeEach(async () => {
  if (close) await close();
  ({ db, close } = await useTestDb());
  mediaDir = await mkdtemp(join(tmpdir(), "ek-worker-"));
});
afterAll(async () => {
  await close?.();
  await rm(mediaDir, { recursive: true, force: true });
});

async function newWord(text: string) {
  const ch = await makeChapter(db, { number: 1, words: [{ text, approved: false, image: false, audio: false }] });
  const id = ch.words[0]!.id;
  await enqueue(db, "find_images", id);
  await enqueue(db, "generate_audio", id);
  await refreshWordStatus(db, id);
  return id;
}

const deps = (over: Partial<WorkerDeps> = {}): WorkerDeps => ({
  db,
  mediaDir,
  ai: mockProvider(),
  images: seedImageSource(),
  budgetUsd: 5,
  log: () => {},
  ...over,
});
const status = async (id: number) => (await db.select().from(words).where(eq(words.id, id)))[0]!.status;

describe("worker", () => {
  it("a tick runs a queued job and marks the word for review", async () => {
    const id = await newWord("apple");
    expect(await status(id)).toBe("processing");
    expect(await workerTick(deps())).toBe("ran");
    expect(await status(id)).toBe("processing");
    expect(await workerTick(deps())).toBe("ran");
    expect(await status(id)).toBe("needs_review");
    expect(await workerTick(deps())).toBe("idle");
  });

  it("a failing job is retried and then marks the word failed with the error", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "apple", approved: false, audio: false }] });
    const id = ch.words[0]!.id;
    await enqueue(db, "generate_audio", id);
    const broken: AiProvider = {
      ...mockProvider(),
      async speak() {
        throw new AiError("OpenAI 500: down");
      },
    };
    // A second ahead: the database clock (Docker) may run slightly behind the test's.
    let now = new Date(Date.now() + 1000);
    const d = () => deps({ ai: broken, now: () => now });
    expect(await workerTick(d())).toBe("ran");
    expect(await status(id)).toBe("processing");
    expect(await workerTick(d())).toBe("idle");
    now = new Date(now.getTime() + BACKOFF_MS[0]!);
    await workerTick(d());
    now = new Date(now.getTime() + BACKOFF_MS[1]!);
    await workerTick(d());
    expect(await status(id)).toBe("failed");
    expect(await wordJobs(db, id)).toEqual([{ type: "generate_audio", status: "failed", error: "OpenAI 500: down" }]);
  });

  it("an exhausted budget stops the worker from taking jobs", async () => {
    const id = await newWord("apple");
    await db.insert(jobs).values({ type: "find_images", wordId: null, status: "done", costUsd: "5" });
    expect(await workerTick(deps({ budgetUsd: 5 }))).toBe("budget");
    expect((await wordJobs(db, id)).map((j) => j.status)).toEqual(["queued", "queued"]);
  });

  it("the budget is free again in a new month", async () => {
    await newWord("apple");
    const lastMonth = new Date(Date.now() - 40 * 86_400_000);
    await db.insert(jobs).values({
      type: "find_images",
      wordId: null,
      status: "done",
      costUsd: "5",
      createdAt: lastMonth,
      updatedAt: lastMonth,
    });
    expect(await workerTick(deps({ budgetUsd: 5, now: () => new Date(Date.now() + 1000) }))).toBe("ran");
  });

  it("runWorker stops when the signal aborts", async () => {
    const id = await newWord("apple");
    const ctrl = new AbortController();
    const done = runWorker(deps(), { pollMs: 10, signal: ctrl.signal });
    for (let i = 0; i < 200 && (await status(id)) !== "needs_review"; i++) await new Promise((r) => setTimeout(r, 10));
    ctrl.abort();
    await expect(done).resolves.toBeUndefined();
    expect(await status(id)).toBe("needs_review");
  });
});
