import { ChapterCreate, ChapterStatusChange, ChapterUpdate } from "@ek/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { chapters, words } from "../db/schema.js";
import type { AdminEnv } from "./auth.js";
import { HttpError, idParam, isUniqueViolation, jsonBody, notFound } from "./http.js";
import { adminChapterDetail, adminChapterList, adminChapterSummary } from "./queries.js";
import type { AdminDeps } from "./routes.js";
import { canPublish } from "./rules.js";

export function chapterRoutes({ db, content }: AdminDeps): Hono<AdminEnv> {
  const changed = () => content.invalidate();

  const summaryOr404 = async (id: number) => {
    const s = await adminChapterSummary(db, id);
    if (!s) throw notFound();
    return s;
  };

  const withNumberCheck = async <T>(write: () => Promise<T>): Promise<T> => {
    try {
      return await write();
    } catch (e) {
      if (isUniqueViolation(e)) throw new HttpError(409, "number_taken");
      throw e;
    }
  };

  return new Hono<AdminEnv>()
    .get("/chapters", async (c) => c.json(await adminChapterList(db)))
    .post("/chapters", async (c) => {
      const body = await jsonBody(c, ChapterCreate);
      const [row] = await withNumberCheck(() =>
        db
          .insert(chapters)
          .values({ ...body, sortOrder: body.number })
          .returning({ id: chapters.id }),
      );
      changed();
      return c.json(await summaryOr404((row as { id: number }).id), 201);
    })
    .get("/chapters/:id", async (c) => {
      const detail = await adminChapterDetail(db, idParam(c, "id"));
      if (!detail) throw notFound();
      return c.json(detail);
    })
    .patch("/chapters/:id", async (c) => {
      const id = idParam(c, "id");
      const body = await jsonBody(c, ChapterUpdate);
      await summaryOr404(id);
      if (body.coverWordId != null) {
        const [own] = await db
          .select({ id: words.id })
          .from(words)
          .where(and(eq(words.id, body.coverWordId), eq(words.chapterId, id)));
        if (!own) throw new HttpError(400, "cover_not_in_chapter");
      }
      if (Object.keys(body).length > 0) {
        // Chapters are listed by number; sortOrder follows it (the seed does the same).
        const set = body.number === undefined ? body : { ...body, sortOrder: body.number };
        await withNumberCheck(() => db.update(chapters).set(set).where(eq(chapters.id, id)));
        changed();
      }
      return c.json(await summaryOr404(id));
    })
    .post("/chapters/:id/status", async (c) => {
      const id = idParam(c, "id");
      const { status } = await jsonBody(c, ChapterStatusChange);
      await summaryOr404(id);
      if (status === "published") {
        const list = await db.select().from(words).where(eq(words.chapterId, id));
        if (!canPublish(list)) throw new HttpError(409, "too_few_words");
      }
      await db.update(chapters).set({ status }).where(eq(chapters.id, id));
      changed();
      return c.json(await summaryOr404(id));
    })
    .delete("/chapters/:id", async (c) => {
      const id = idParam(c, "id");
      const deleted = await db.delete(chapters).where(eq(chapters.id, id)).returning({ id: chapters.id });
      if (deleted.length === 0) throw notFound();
      changed();
      return c.body(null, 204);
    });
}
