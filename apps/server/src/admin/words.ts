import { type JobType, WordBatch, WordChapter, WordCreate, WordMove, WordUpdate } from "@ek/shared";
import { and, asc, eq, max } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { enqueue, refreshWordStatus, wordJobs } from "../ai/queue.js";
import type { Db } from "../db/client.js";
import { candidates, chapters, jobs, words } from "../db/schema.js";
import { setWordAssets, wordOr404, wordRow } from "../word-assets.js";
import type { AdminEnv } from "./auth.js";
import { HttpError, idParam, jsonBody, notFound } from "./http.js";
import { adminChapterDetail } from "./queries.js";
import type { AdminDeps } from "./routes.js";
import { wordStatus } from "./rules.js";

/**
 * What the AI has to do for a word: a word typed in Polish waits for its English, which then queues the picture and
 * recording (handlers.ts); a word in English gets them at once and its Polish on the side.
 */
export function wordJobsFor(row: { text: string | null; textPl: string | null }): JobType[] {
  if (row.text === null) return ["translate"];
  const media: JobType[] = ["find_images", "generate_audio"];
  return row.textPl === null ? [...media, "translate"] : media;
}

async function nextSortOrder(db: Pick<Db, "select">, chapterId: number): Promise<number> {
  const [last] = await db
    .select({ max: max(words.sortOrder) })
    .from(words)
    .where(eq(words.chapterId, chapterId));
  return last?.max === null || last?.max === undefined ? 0 : last.max + 1;
}

async function chapterOr404(db: Db, chapterId: number): Promise<void> {
  const [ch] = await db.select({ id: chapters.id }).from(chapters).where(eq(chapters.id, chapterId));
  if (!ch) throw notFound();
}

async function startJobs(db: Db, wordId: number, types: JobType[]): Promise<void> {
  for (const type of types) await enqueue(db, type, wordId);
  await refreshWordStatus(db, wordId);
}

export function wordRoutes({ db, content }: AdminDeps): Hono<AdminEnv> {
  const changed = () => content.invalidate();

  /**
   * Admin asked for new AI output. Picture jobs only add candidates to an approved word, so it stays approved;
   * a new recording replaces the old one, so the word loses its approval first and the worker may set it.
   */
  const regenerate = (type: JobType) => async (c: Context<AdminEnv>) => {
    const id = idParam(c, "id");
    const row = await wordRow(db, id);
    if (row.text === null) throw new HttpError(409, "no_english"); // pictures and voice are for the English word
    if (type === "generate_audio" && row.status === "approved") {
      const status = wordStatus({
        hasImage: row.imageAssetId !== null,
        hasAudio: row.audioAssetId !== null,
        approved: false,
      });
      await db.update(words).set({ status }).where(eq(words.id, id));
      changed();
    }
    await startJobs(db, id, [type]);
    return c.json(await wordOr404(db, id));
  };

  return new Hono<AdminEnv>()
    .post("/chapters/:id/words", async (c) => {
      const chapterId = idParam(c, "id");
      const body = await jsonBody(c, WordCreate);
      await chapterOr404(db, chapterId);
      const values = { text: body.text ?? null, textPl: body.textPl ?? null };
      const [row] = await db
        .insert(words)
        .values({
          chapterId,
          ...values,
          aiHint: body.aiHint ?? null,
          status: "pending",
          sortOrder: await nextSortOrder(db, chapterId),
        })
        .returning({ id: words.id });
      const id = (row as { id: number }).id;
      await startJobs(db, id, wordJobsFor(values));
      changed();
      return c.json(await wordOr404(db, id), 201);
    })
    .post("/chapters/:id/words/batch", async (c) => {
      const chapterId = idParam(c, "id");
      const { rows } = await jsonBody(c, WordBatch);
      await chapterOr404(db, chapterId);
      // All rows or none, with their jobs, in the order of the admin's table.
      const ids = await db.transaction(async (tx) => {
        const start = await nextSortOrder(tx, chapterId);
        const values = rows.map((r, i) => ({
          chapterId,
          text: r.en ?? null,
          textPl: r.pl ?? null,
          status: "pending" as const,
          sortOrder: start + i,
        }));
        const inserted = await tx.insert(words).values(values).returning({ id: words.id });
        const queued = inserted.flatMap(({ id }, i) =>
          wordJobsFor(values[i] as (typeof values)[number]).map((type) => ({ type, wordId: id })),
        );
        if (queued.length > 0) await tx.insert(jobs).values(queued);
        return inserted.map((r) => r.id);
      });
      for (const id of ids) await refreshWordStatus(db, id);
      changed();
      return c.json(await adminChapterDetail(db, chapterId), 201);
    })
    .patch("/words/:id", async (c) => {
      const id = idParam(c, "id");
      const body = await jsonBody(c, WordUpdate);
      const row = await wordRow(db, id);
      const set: Partial<typeof words.$inferInsert> = {};
      if (body.aiHint !== undefined) set.aiHint = body.aiHint;
      const textPl = body.textPl === undefined ? undefined : body.textPl === "" ? null : body.textPl;
      if (textPl !== undefined && textPl !== row.textPl) {
        if (textPl === null && (body.text ?? row.text) === null) throw new HttpError(400, "text_required");
        set.textPl = textPl;
      }
      if (body.text !== undefined && body.text !== row.text) {
        // The old pronunciation does not fit the new text; the picture may still be right (spec 7.2.6).
        set.text = body.text;
        set.audioAssetId = null;
        set.status = wordStatus({ hasImage: row.imageAssetId !== null, hasAudio: false, approved: false });
      }
      if (Object.keys(set).length > 0) {
        await db.update(words).set(set).where(eq(words.id, id));
        const now = { text: set.text ?? row.text, textPl: set.textPl === undefined ? row.textPl : set.textPl };
        // Spec 7.2.6: new text, new pronunciation and a new picture search (the current picture stays).
        // New Polish for a word still without English means translating again.
        if (set.text !== undefined || (now.text === null && set.textPl !== undefined))
          await startJobs(db, id, wordJobsFor(now));
        changed();
      }
      return c.json(await wordOr404(db, id));
    })
    .post("/words/:id/search-images", regenerate("find_images"))
    .post("/words/:id/generate-image", regenerate("generate_image"))
    .post("/words/:id/generate-audio", regenerate("generate_audio"))
    .post("/words/:id/retry", async (c) => {
      const id = idParam(c, "id");
      const row = await wordRow(db, id);
      const failed = (await wordJobs(db, id))
        .filter((j) => j.status === "failed")
        .map((j) => j.type)
        // Without English only the translation can run; the word's other jobs start once it lands.
        .filter((type) => row.text !== null || type === "translate");
      if (failed.length === 0) throw new HttpError(409, "nothing_to_retry");
      await startJobs(db, id, failed);
      return c.json(await wordOr404(db, id));
    })
    .post("/words/:id/move", async (c) => {
      const id = idParam(c, "id");
      const { direction } = await jsonBody(c, WordMove);
      const row = await wordRow(db, id);
      await db.transaction(async (tx) => {
        const list = await tx
          .select({ id: words.id })
          .from(words)
          .where(eq(words.chapterId, row.chapterId))
          .orderBy(asc(words.sortOrder), asc(words.id));
        const ids = list.map((w) => w.id);
        const i = ids.indexOf(id);
        const j = direction === "up" ? i - 1 : i + 1;
        if (j >= 0 && j < ids.length) [ids[i], ids[j]] = [ids[j] as number, ids[i] as number];
        // Renumber the whole chapter, which also repairs equal sort orders.
        for (const [sortOrder, wid] of ids.entries())
          await tx.update(words).set({ sortOrder }).where(eq(words.id, wid));
      });
      changed();
      return c.json((await adminChapterDetail(db, row.chapterId))?.words ?? []);
    })
    .post("/words/:id/chapter", async (c) => {
      const id = idParam(c, "id");
      const { chapterId } = await jsonBody(c, WordChapter);
      const row = await wordRow(db, id);
      await chapterOr404(db, chapterId);
      if (chapterId !== row.chapterId) {
        // Picture, recording and approval travel with the word; the old chapter loses it as its cover.
        await db.transaction(async (tx) => {
          await tx
            .update(chapters)
            .set({ coverWordId: null })
            .where(and(eq(chapters.id, row.chapterId), eq(chapters.coverWordId, id)));
          await tx
            .update(words)
            .set({ chapterId, sortOrder: await nextSortOrder(tx, chapterId) })
            .where(eq(words.id, id));
        });
        changed();
      }
      return c.json(await adminChapterDetail(db, row.chapterId));
    })
    .post("/words/:id/approve", async (c) => {
      const id = idParam(c, "id");
      const row = await wordRow(db, id);
      // The admin approves what children will see; without English there is nothing to see yet.
      if (row.text === null) throw new HttpError(409, "no_english");
      const status = wordStatus({
        hasImage: row.imageAssetId !== null,
        hasAudio: row.audioAssetId !== null,
        approved: true,
      });
      if (status !== "approved") throw new HttpError(409, "incomplete");
      await db.update(words).set({ status }).where(eq(words.id, id));
      changed();
      return c.json(await wordOr404(db, id));
    })
    .post("/words/:id/candidates/:candidateId/select", async (c) => {
      const id = idParam(c, "id");
      const candidateId = idParam(c, "candidateId");
      await wordRow(db, id);
      const [cand] = await db
        .select({ assetId: candidates.assetId })
        .from(candidates)
        .where(and(eq(candidates.id, candidateId), eq(candidates.wordId, id)));
      if (!cand) throw notFound();
      const word = await setWordAssets(db, id, { imageAssetId: cand.assetId });
      changed();
      return c.json(word);
    })
    .delete("/words/:id", async (c) => {
      const id = idParam(c, "id");
      await wordRow(db, id);
      await db.transaction(async (tx) => {
        // chapters.cover_word_id has no foreign key (it would make a cycle), so clear it here.
        await tx.update(chapters).set({ coverWordId: null }).where(eq(chapters.coverWordId, id));
        await tx.delete(words).where(eq(words.id, id));
      });
      changed();
      return c.body(null, 204);
    });
}
