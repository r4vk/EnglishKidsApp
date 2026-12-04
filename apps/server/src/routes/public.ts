import { Hono } from "hono";
import type { Db } from "../db/client.js";
import { getVisibleChapterWords, listCredits, listVisibleChapters } from "../visibility.js";

const PUBLIC_CACHE = "public, max-age=60";

export function publicRoutes(db: Db): Hono {
  return new Hono()
    .get("/api/chapters", async (c) => {
      c.header("Cache-Control", PUBLIC_CACHE);
      return c.json(await listVisibleChapters(db));
    })
    .get("/api/chapters/:id/words", async (c) => {
      const id = Number(c.req.param("id"));
      const body = Number.isSafeInteger(id) && id > 0 ? await getVisibleChapterWords(db, id) : null;
      if (!body) return c.json({ error: "not_found" }, 404);
      c.header("Cache-Control", PUBLIC_CACHE);
      return c.json(body);
    })
    .get("/api/credits", async (c) => {
      c.header("Cache-Control", PUBLIC_CACHE);
      return c.json(await listCredits(db));
    });
}
