import { createHash } from "node:crypto";
import type { Db } from "../../src/db/client.js";
import { assets, chapters, words } from "../../src/db/schema.js";

let counter = 0;
const fakeName = (ext: string) => `${createHash("sha256").update(`f${counter++}`).digest("hex")}.${ext}`;

export async function makeAsset(db: Db, kind: "image" | "audio", license: string | null = "CC0") {
  const [a] = await db
    .insert(assets)
    .values({
      kind,
      source: "seed",
      fileName: fakeName(kind === "image" ? "webp" : "mp3"),
      mime: kind === "image" ? "image/webp" : "audio/mpeg",
      license: kind === "image" ? license : null,
      author: kind === "image" ? "Test Author" : null,
    })
    .returning();
  return a!;
}

export interface WordSpec {
  text: string | null;
  textPl?: string | null;
  approved?: boolean;
  image?: boolean;
  audio?: boolean;
  imageAssetId?: number;
}

export async function makeChapter(
  db: Db,
  opts: { number: number; title?: string; status?: "draft" | "published" | "hidden"; words?: WordSpec[] },
) {
  const [ch] = await db
    .insert(chapters)
    .values({ number: opts.number, title: opts.title ?? `Chapter ${opts.number}`, status: opts.status ?? "draft" })
    .returning();
  const created = [];
  for (const [i, w] of (opts.words ?? []).entries()) {
    const imageAssetId = w.imageAssetId ?? (w.image === false ? null : (await makeAsset(db, "image")).id);
    const audioAssetId = w.audio === false ? null : (await makeAsset(db, "audio")).id;
    const [row] = await db
      .insert(words)
      .values({
        chapterId: ch!.id,
        text: w.text,
        textPl: w.textPl ?? null,
        status: w.approved === false ? "needs_review" : "approved",
        imageAssetId,
        audioAssetId,
        sortOrder: i,
      })
      .returning();
    created.push(row!);
  }
  return { ...ch!, words: created };
}
