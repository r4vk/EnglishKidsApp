import type { AdminWord } from "@ek/shared";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { notFound } from "./admin/http.js";
import { adminWord } from "./admin/queries.js";
import type { Db } from "./db/client.js";
import { words } from "./db/schema.js";

// Shared by the admin routes and the AI worker.

export async function wordRow(db: Db, id: number) {
  const [row] = await db.select().from(words).where(eq(words.id, id));
  if (!row) throw notFound();
  return row;
}

export async function wordOr404(db: Db, id: number): Promise<AdminWord> {
  const w = await adminWord(db, id);
  if (!w) throw notFound();
  return w;
}

/**
 * Sets a new picture and/or recording; the admin has to look at the word again, so the approval goes.
 * One UPDATE that writes only the columns in `patch` and derives the status in SQL from the values after the
 * change, so a concurrent write to the other column (admin vs worker) is never undone.
 * With worker guards an approved word (and, if asked, a filled column or changed text) is left alone; result null.
 */
export async function setWordAssets(db: Db, wordId: number, patch: AssetPatch): Promise<AdminWord>;
export async function setWordAssets(
  db: Db,
  wordId: number,
  patch: AssetPatch,
  opts: WorkerGuards,
): Promise<AdminWord | null>;
export async function setWordAssets(
  db: Db,
  wordId: number,
  patch: AssetPatch,
  opts: Partial<WorkerGuards> = {},
): Promise<AdminWord | null> {
  const image = patch.imageAssetId === undefined ? sql`${words.imageAssetId}` : sql`${patch.imageAssetId}::int`;
  const audio = patch.audioAssetId === undefined ? sql`${words.audioAssetId}` : sql`${patch.audioAssetId}::int`;
  const set: Partial<typeof words.$inferInsert> = {};
  if (patch.imageAssetId !== undefined) set.imageAssetId = patch.imageAssetId;
  if (patch.audioAssetId !== undefined) set.audioAssetId = patch.audioAssetId;
  const status = sql`(CASE WHEN ${image} IS NOT NULL AND ${audio} IS NOT NULL
    THEN 'needs_review' ELSE 'pending' END)::word_status`;
  // The worker's preconditions live in the WHERE, so they hold at the moment of the write, not of an earlier read.
  const guarded = opts.onlyIfNotApproved === true;
  const where = and(
    eq(words.id, wordId),
    guarded ? ne(words.status, "approved") : undefined,
    opts.onlyIfEmpty === "image" ? isNull(words.imageAssetId) : undefined,
    opts.onlyIfEmpty === "audio" ? isNull(words.audioAssetId) : undefined,
    opts.expectText !== undefined ? eq(words.text, opts.expectText) : undefined,
  );
  const updated = await db
    .update(words)
    .set({ ...set, status })
    .where(where)
    .returning({ id: words.id });
  if (updated.length === 0) {
    if (guarded) return null;
    throw notFound();
  }
  return wordOr404(db, wordId);
}

/** Worker writes: skip an approved word, and optionally a filled column or a word whose text has changed. */
type WorkerGuards = { onlyIfNotApproved: true; onlyIfEmpty?: "image" | "audio"; expectText?: string };

type AssetPatch = { imageAssetId?: number | null; audioAssetId?: number | null };
