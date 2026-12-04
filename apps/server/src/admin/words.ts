import { type AdminWord, WordCreate, WordMove, WordUpdate } from "@ek/shared";
import { and, asc, eq, max } from "drizzle-orm";
import { Hono } from "hono";
import type { Db } from "../db/client.js";
import { candidates, chapters, words } from "../db/schema.js";
import type { AdminEnv } from "./auth.js";
import { HttpError, idParam, jsonBody, notFound } from "./http.js";
import { adminChapterDetail, adminWord } from "./queries.js";
import type { AdminDeps } from "./routes.js";
import { wordStatus } from "./rules.js";

async function wordRow(db: Db, id: number) {
  const [row] = await db.select().from(words).where(eq(words.id, id));
  if (!row) throw notFound();
  return row;
}

async function wordOr404(db: Db, id: number): Promise<AdminWord> {
  const w = await adminWord(db, id);
  if (!w) throw notFound();
  return w;
}

/** Sets a new picture and/or recording; the admin has to look at the word again, so the approval goes. */
export async function setWordAssets(
  db: Db,
  wordId: number,
  patch: { imageAssetId?: number | null; audioAssetId?: number | null },
): Promise<AdminWord> {
  const row = await wordRow(db, wordId);
  const imageAssetId = patch.imageAssetId === undefined ? row.imageAssetId : patch.imageAssetId;
  const audioAssetId = patch.audioAssetId === undefined ? row.audioAssetId : patch.audioAssetId;
  const status = wordStatus({ hasImage: imageAssetId !== null, hasAudio: audioAssetId !== null, approved: false });
  await db.update(words).set({ imageAssetId, audioAssetId, status }).where(eq(words.id, wordId));
  return wordOr404(db, wordId);
}

export function wordRoutes({ db, content }: AdminDeps): Hono<AdminEnv> {
  const changed = () => content.invalidate();

  return new Hono<AdminEnv>()
    .post("/chapters/:id/words", async (c) => {
      const chapterId = idParam(c, "id");
      const body = await jsonBody(c, WordCreate);
      const [ch] = await db.select({ id: chapters.id }).from(chapters).where(eq(chapters.id, chapterId));
      if (!ch) throw notFound();
      const [last] = await db
        .select({ max: max(words.sortOrder) })
        .from(words)
        .where(eq(words.chapterId, chapterId));
      const [row] = await db
        .insert(words)
        .values({
          chapterId,
          text: body.text,
          aiHint: body.aiHint ?? null,
          status: "pending",
          sortOrder: last?.max === null || last?.max === undefined ? 0 : last.max + 1,
        })
        .returning({ id: words.id });
      changed();
      return c.json(await wordOr404(db, (row as { id: number }).id), 201);
    })
    .patch("/words/:id", async (c) => {
      const id = idParam(c, "id");
      const body = await jsonBody(c, WordUpdate);
      const row = await wordRow(db, id);
      const set: Partial<typeof words.$inferInsert> = {};
      if (body.aiHint !== undefined) set.aiHint = body.aiHint;
      if (body.text !== undefined && body.text !== row.text) {
        // The old pronunciation does not fit the new text; the picture may still be right (spec 7.2.6).
        set.text = body.text;
        set.audioAssetId = null;
        set.status = wordStatus({ hasImage: row.imageAssetId !== null, hasAudio: false, approved: false });
      }
      if (Object.keys(set).length > 0) {
        await db.update(words).set(set).where(eq(words.id, id));
        changed();
      }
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
    .post("/words/:id/approve", async (c) => {
      const id = idParam(c, "id");
      const row = await wordRow(db, id);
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
