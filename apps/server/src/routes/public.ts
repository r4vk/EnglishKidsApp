import { Hono } from "hono";
import type { ContentCache } from "../content-cache.js";

/** Public, unauthenticated API. Served from the in-memory snapshot, never straight from the database. */
export function publicRoutes(content: ContentCache): Hono {
  return new Hono()
    .get("/api/content", async (c) => {
      const snapshot = await content.get();
      c.header("ETag", snapshot.etag);
      // Always revalidate: a new word must reach the next child who opens the app.
      c.header("Cache-Control", "no-cache");
      const ifNoneMatch = c.req.header("if-none-match");
      if (ifNoneMatch?.split(",").some((tag) => tag.trim() === snapshot.etag)) return c.body(null, 304);
      return c.json(snapshot.bundle);
    })
    .get("/api/credits", async (c) => {
      const snapshot = await content.get();
      c.header("Cache-Control", "public, max-age=300");
      return c.json(snapshot.credits);
    });
}
