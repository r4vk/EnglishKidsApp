import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BACKOFF_MS,
  claimNext,
  completeJob,
  enqueue,
  failJob,
  monthSpentUsd,
  queueCounts,
  refreshWordStatus,
  requeueStale,
  wordJobs,
} from "../src/ai/queue.js";
import { createDb, type Db } from "../src/db/client.js";
import { jobs, words } from "../src/db/schema.js";
import { TEST_URL, useTestDb } from "./helpers/db.js";
import { makeAsset, makeChapter } from "./helpers/fixtures.js";

let db: Db;
let close: () => Promise<void>;
let wordId: number;

beforeEach(async () => {
  if (close) await close();
  ({ db, close } = await useTestDb());
  const ch = await makeChapter(db, {
    number: 1,
    words: [{ text: "apple", approved: false, image: false, audio: false }],
  });
  wordId = ch.words[0]!.id;
});
afterAll(async () => close?.());

/** run_after comes from the database clock, which may run a little ahead of this process's clock. */
const soon = () => new Date(Date.now() + 1000);
const jobRow = async (id: number) => (await db.select().from(jobs).where(eq(jobs.id, id)))[0]!;

describe("job queue", () => {
  it("enqueue does not duplicate a queued job of the same type", async () => {
    const a = await enqueue(db, "find_images", wordId);
    const b = await enqueue(db, "find_images", wordId);
    const c = await enqueue(db, "generate_audio", wordId);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
    expect(await db.select().from(jobs)).toHaveLength(2);
  });

  it("claimNext takes the oldest due job and skips future ones", async () => {
    const now = new Date(Date.now() + 1000);
    const later = await enqueue(db, "find_images", wordId);
    await db
      .update(jobs)
      .set({ runAfter: new Date(now.getTime() + 60_000) })
      .where(eq(jobs.id, later));
    const due = await enqueue(db, "generate_audio", wordId);
    const job = await claimNext(db, now);
    expect(job).toEqual({ id: due, type: "generate_audio", wordId, attempts: 1 });
    expect((await jobRow(due)).status).toBe("running");
    expect(await claimNext(db, now)).toBeNull();
  });

  it("two concurrent claims never return the same job", async () => {
    await enqueue(db, "find_images", wordId);
    const [a, b] = await Promise.all([claimNext(db, soon()), claimNext(db, soon())]);
    expect([a, b].filter((j) => j !== null)).toHaveLength(1);
  });

  it("failJob retries with backoff, then fails after 3 attempts", async () => {
    const id = await enqueue(db, "find_images", wordId);
    let now = soon();
    await claimNext(db, now);
    expect(await failJob(db, id, "boom", 0, now)).toBe("retry");
    expect((await jobRow(id)).runAfter.getTime()).toBe(now.getTime() + BACKOFF_MS[0]!);
    expect(await claimNext(db, now)).toBeNull();
    now = new Date(now.getTime() + BACKOFF_MS[0]!);
    await claimNext(db, now);
    expect(await failJob(db, id, "boom", 0, now)).toBe("retry");
    expect((await jobRow(id)).runAfter.getTime()).toBe(now.getTime() + BACKOFF_MS[1]!);
    now = new Date(now.getTime() + BACKOFF_MS[1]!);
    expect((await claimNext(db, now))?.attempts).toBe(3);
    expect(await failJob(db, id, "x".repeat(600), 0, now)).toBe("failed");
    const row = await jobRow(id);
    expect(row.status).toBe("failed");
    expect(row.error).toHaveLength(500);
  });

  it("failJob and completeJob add up the cost", async () => {
    const id = await enqueue(db, "find_images", wordId);
    await claimNext(db, soon());
    await failJob(db, id, "boom", 0.01, new Date(0));
    await claimNext(db, soon());
    await completeJob(db, id, 0.0205);
    const row = await jobRow(id);
    expect(row.status).toBe("done");
    expect(Number(row.costUsd)).toBeCloseTo(0.0305, 4);
  });

  it("requeueStale puts a hung job back and fails one that used all attempts", async () => {
    const hung = await enqueue(db, "find_images", wordId);
    const spent = await enqueue(db, "generate_audio", wordId);
    await claimNext(db, soon());
    await claimNext(db, soon());
    await db.update(jobs).set({ attempts: 3 }).where(eq(jobs.id, spent));
    const old = new Date(Date.now() - 3_600_000);
    await db.execute(sql`UPDATE jobs SET updated_at = ${old.toISOString()}::timestamptz`);
    expect(await requeueStale(db, new Date(Date.now() - 60_000))).toBe(2);
    expect((await jobRow(hung)).status).toBe("queued");
    const failed = await jobRow(spent);
    expect(failed.status).toBe("failed");
    expect(failed.error).toBe("Zadanie przerwane (restart workera).");
  });

  it("requeueStale failing a job refreshes the word's status", async () => {
    const spent = await enqueue(db, "generate_audio", wordId);
    await claimNext(db, soon());
    await db.update(jobs).set({ attempts: 3 }).where(eq(jobs.id, spent));
    await db.update(words).set({ status: "processing" }).where(eq(words.id, wordId));
    await db.execute(sql`UPDATE jobs SET updated_at = now() - interval '1 hour'`);
    await requeueStale(db, new Date(Date.now() - 60_000));
    const [w] = await db.select({ status: words.status }).from(words).where(eq(words.id, wordId));
    expect(w?.status).toBe("failed");
  });

  it("refreshWordStatus never undoes an approval that lands while it computes", async () => {
    await db
      .update(words)
      .set({ imageAssetId: (await makeAsset(db, "image")).id, audioAssetId: (await makeAsset(db, "audio")).id })
      .where(eq(words.id, wordId));
    await db.update(words).set({ status: "processing" }).where(eq(words.id, wordId));
    // The admin's approval holds the row lock while the worker reads "processing" and tries to write.
    const admin = createDb(TEST_URL, { max: 1 });
    const watcher = createDb(TEST_URL, { max: 1 });
    try {
      let refresh: Promise<void> = Promise.resolve();
      await admin.db.transaction(async (tx) => {
        await tx.update(words).set({ status: "approved" }).where(eq(words.id, wordId));
        refresh = refreshWordStatus(db, wordId);
        await vi.waitFor(async () => {
          const blocked = await watcher.db.execute(
            sql`SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE 'update "words"%'`,
          );
          expect(blocked.length).toBe(1);
        });
      });
      await refresh;
    } finally {
      await admin.close();
      await watcher.close();
    }
    const [w] = await db.select({ status: words.status }).from(words).where(eq(words.id, wordId));
    expect(w?.status).toBe("approved");
  });

  it("monthSpentUsd counts only this UTC month", async () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const a = await enqueue(db, "find_images", wordId);
    const b = await enqueue(db, "generate_audio", wordId);
    await db.execute(sql`UPDATE jobs SET cost_usd = 1.5, updated_at = '2026-12-01T00:00:00Z' WHERE id = ${a}`);
    await db.execute(sql`UPDATE jobs SET cost_usd = 2, updated_at = '2026-11-30T23:59:59Z' WHERE id = ${b}`);
    expect(await monthSpentUsd(db, now)).toBeCloseTo(1.5);
  });

  it("a backlog job queued last month counts in the month it ran", async () => {
    const id = await enqueue(db, "find_images", wordId);
    await db.execute(
      sql`UPDATE jobs SET created_at = now() - interval '40 days', run_after = now() - interval '40 days'`,
    );
    await claimNext(db, new Date(Date.now() + 1000));
    await completeJob(db, id, 2);
    expect(await monthSpentUsd(db)).toBeCloseTo(2);
  });

  it("deleting a word keeps its jobs and their cost", async () => {
    const id = await enqueue(db, "find_images", wordId);
    await db.update(jobs).set({ costUsd: "0.5" }).where(eq(jobs.id, id));
    await db.delete(words).where(eq(words.id, wordId));
    const row = await jobRow(id);
    expect(row.wordId).toBeNull();
    expect(await monthSpentUsd(db)).toBeCloseTo(0.5);
  });

  it("wordJobs shows the latest job per type and hides a failure superseded by a newer job", async () => {
    const audio = await enqueue(db, "generate_audio", wordId);
    await db.update(jobs).set({ status: "failed", error: "boom" }).where(eq(jobs.id, audio));
    const images = await enqueue(db, "find_images", wordId);
    await db.update(jobs).set({ status: "failed", error: "old" }).where(eq(jobs.id, images));
    await enqueue(db, "find_images", wordId);
    expect(await wordJobs(db, wordId)).toEqual([
      { type: "find_images", status: "queued", error: null },
      { type: "generate_audio", status: "failed", error: "boom" },
    ]);
    expect(await queueCounts(db)).toEqual({ queued: 1, running: 0, failed: 1 });
  });

  it("refreshWordStatus marks a word processing while a job is queued", async () => {
    await enqueue(db, "generate_audio", wordId);
    await refreshWordStatus(db, wordId);
    expect((await db.select().from(words).where(eq(words.id, wordId)))[0]!.status).toBe("processing");
  });
});
