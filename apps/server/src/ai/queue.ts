import type { AdminJob, JobType } from "@ek/shared";
import { and, eq, gte, lt, sql, sum } from "drizzle-orm";
import { pipelineStatus } from "../admin/rules.js";
import type { Db } from "../db/client.js";
import { jobs, words } from "../db/schema.js";

// The AI job queue lives in the jobs table (spec 8). Workers claim jobs with FOR UPDATE SKIP LOCKED,
// so two workers never take the same job.

export const MAX_ATTEMPTS = 3;
/** Pause before the 2nd and the 3rd attempt. */
export const BACKOFF_MS = [30_000, 120_000];
const ERROR_MAX = 500;

export interface ClaimedJob {
  id: number;
  type: JobType;
  wordId: number | null;
  attempts: number;
}

/** Queues a job, or returns the one already queued for the same word and type. */
export async function enqueue(db: Db, type: JobType, wordId: number): Promise<number> {
  const [queued] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.type, type), eq(jobs.wordId, wordId), eq(jobs.status, "queued")));
  if (queued) return queued.id;
  const [row] = await db.insert(jobs).values({ type, wordId }).returning({ id: jobs.id });
  return (row as { id: number }).id;
}

export async function claimNext(db: Db, now: Date = new Date()): Promise<ClaimedJob | null> {
  const at = now.toISOString();
  const rows = await db.execute<{ id: number; type: JobType; word_id: number | null; attempts: number }>(sql`
    UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = ${at}::timestamptz
    WHERE id = (
      SELECT id FROM jobs WHERE status = 'queued' AND run_after <= ${at}::timestamptz
      ORDER BY run_after, id FOR UPDATE SKIP LOCKED LIMIT 1
    )
    RETURNING id, type, word_id, attempts`);
  const r = rows[0];
  return r ? { id: r.id, type: r.type, wordId: r.word_id, attempts: r.attempts } : null;
}

const addCost = (costUsd: number) => sql`${jobs.costUsd} + ${costUsd.toFixed(4)}::numeric`;

export async function completeJob(db: Db, id: number, costUsd: number): Promise<void> {
  await db
    .update(jobs)
    .set({ status: "done", error: null, costUsd: addCost(costUsd) })
    .where(eq(jobs.id, id));
}

/** Records a failed attempt: back to the queue after a pause, or failed for good after MAX_ATTEMPTS. */
export async function failJob(
  db: Db,
  id: number,
  error: string,
  costUsd: number,
  now: Date = new Date(),
): Promise<"retry" | "failed"> {
  const [row] = await db.select({ attempts: jobs.attempts }).from(jobs).where(eq(jobs.id, id));
  const attempts = row?.attempts ?? MAX_ATTEMPTS;
  const message = error.slice(0, ERROR_MAX);
  if (attempts < MAX_ATTEMPTS) {
    const pause = BACKOFF_MS[attempts - 1] ?? BACKOFF_MS[BACKOFF_MS.length - 1] ?? 0;
    await db
      .update(jobs)
      .set({ status: "queued", error: message, runAfter: new Date(now.getTime() + pause), costUsd: addCost(costUsd) })
      .where(eq(jobs.id, id));
    return "retry";
  }
  await db
    .update(jobs)
    .set({ status: "failed", error: message, costUsd: addCost(costUsd) })
    .where(eq(jobs.id, id));
  return "failed";
}

/** Running jobs nobody touched since `olderThan` belong to a worker that died: queue them again. */
export async function requeueStale(db: Db, olderThan: Date): Promise<number> {
  const stale = and(eq(jobs.status, "running"), lt(jobs.updatedAt, olderThan));
  const failed = await db
    .update(jobs)
    .set({ status: "failed", error: "Zadanie przerwane (restart workera)." })
    .where(and(stale, gte(jobs.attempts, MAX_ATTEMPTS)))
    .returning({ id: jobs.id, wordId: jobs.wordId });
  const queued = await db.update(jobs).set({ status: "queued" }).where(stale).returning({ id: jobs.id });
  // A job that gave up must show as an error on its word, not leave it "w toku…" forever.
  for (const wordId of new Set(failed.map((f) => f.wordId))) if (wordId !== null) await refreshWordStatus(db, wordId);
  return failed.length + queued.length;
}

/**
 * What was spent this UTC month. Counted by when a job last ran (updated_at), not when it was queued: a backlog
 * queued while last month's budget was spent still counts against the month in which it runs.
 */
export async function monthSpentUsd(db: Db, now: Date = new Date()): Promise<number> {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [row] = await db
    .select({ total: sum(jobs.costUsd) })
    .from(jobs)
    .where(gte(jobs.updatedAt, start));
  return Number(row?.total ?? 0);
}

/** For each word and job type, the latest job, unless it finished. */
export async function jobsForWords(db: Db, wordIds: number[]): Promise<Map<number, AdminJob[]>> {
  const byWord = new Map<number, AdminJob[]>();
  if (wordIds.length === 0) return byWord;
  const rows = await db.execute<{ word_id: number; type: JobType; status: string; error: string | null }>(sql`
    SELECT DISTINCT ON (word_id, type) word_id, type, status, error FROM jobs
    WHERE word_id IN (${sql.join(
      wordIds.map((id) => sql`${id}`),
      sql`, `,
    )})
    ORDER BY word_id, type, id DESC`);
  for (const r of rows) {
    if (r.status === "done") continue;
    const list = byWord.get(r.word_id) ?? [];
    list.push({ type: r.type, status: r.status as AdminJob["status"], error: r.error });
    byWord.set(r.word_id, list);
  }
  return byWord;
}

export async function wordJobs(db: Db, wordId: number): Promise<AdminJob[]> {
  return (await jobsForWords(db, [wordId])).get(wordId) ?? [];
}

/** Queued and running jobs, and failures that no newer job of the same word and type replaced. */
export async function queueCounts(db: Db): Promise<{ queued: number; running: number; failed: number }> {
  const rows = await db.execute<{ queued: number; running: number; failed: number }>(sql`
    SELECT
      (SELECT count(*) FROM jobs WHERE status = 'queued')::int AS queued,
      (SELECT count(*) FROM jobs WHERE status = 'running')::int AS running,
      (SELECT count(*) FROM (
        SELECT DISTINCT ON (word_id, type) status FROM jobs WHERE word_id IS NOT NULL ORDER BY word_id, type, id DESC
      ) latest WHERE status = 'failed')::int AS failed`);
  const r = rows[0];
  return { queued: r?.queued ?? 0, running: r?.running ?? 0, failed: r?.failed ?? 0 };
}

export async function refreshWordStatus(db: Db, wordId: number): Promise<void> {
  const [row] = await db.select().from(words).where(eq(words.id, wordId));
  if (!row) return;
  const list = await wordJobs(db, wordId);
  const status = pipelineStatus({
    hasImage: row.imageAssetId !== null,
    hasAudio: row.audioAssetId !== null,
    approved: row.status === "approved",
    active: list.some((j) => j.status !== "failed"),
    failed: list.filter((j) => j.status === "failed").map((j) => j.type),
  });
  // Compare-and-set: if the admin changed the status meanwhile (e.g. approved the word), theirs stands.
  if (status !== row.status)
    await db
      .update(words)
      .set({ status })
      .where(and(eq(words.id, wordId), eq(words.status, row.status)));
}
