import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client.js";
import { chapters, words } from "../src/db/schema.js";
import { useTestDb } from "./helpers/db.js";

describe("db schema", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeEach(async () => {
    ({ db, close } = await useTestDb());
  });
  afterEach(async () => close());

  it("stores a chapter with words and defaults", async () => {
    const [ch] = await db.insert(chapters).values({ number: 1, title: "Animals" }).returning();
    expect(ch?.status).toBe("draft");
    const [w] = await db.insert(words).values({ chapterId: ch!.id, text: "o'clock" }).returning();
    expect(w).toMatchObject({ status: "pending", text: "o'clock", imageAssetId: null });
  });

  it("cascades word deletion with chapter", async () => {
    const [ch] = await db.insert(chapters).values({ number: 1, title: "Animals" }).returning();
    await db.insert(words).values({ chapterId: ch!.id, text: "cat" });
    await db.delete(chapters).where(eq(chapters.id, ch!.id));
    expect(await db.select().from(words)).toHaveLength(0);
  });

  it("insert word with neither text nor text_pl is rejected", async () => {
    const [ch] = await db.insert(chapters).values({ number: 1, title: "A" }).returning();
    await expect(db.insert(words).values({ chapterId: ch!.id, text: null, textPl: null })).rejects.toThrow();
  });

  it("insert word with only text_pl is accepted", async () => {
    const [ch] = await db.insert(chapters).values({ number: 1, title: "A" }).returning();
    const [w] = await db.insert(words).values({ chapterId: ch!.id, textPl: "kot" }).returning();
    expect(w).toMatchObject({ text: null, textPl: "kot", status: "pending" });
  });

  it("enforces unique chapter number", async () => {
    await db.insert(chapters).values({ number: 2, title: "A" });
    await expect(db.insert(chapters).values({ number: 2, title: "B" })).rejects.toThrow();
  });
});
