import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { assets, chapters, words } from "../db/schema.js";
import { storeMediaFile } from "../media-store.js";

// ../../seed-assets resolves to apps/server/seed-assets from both src/seed and dist/seed.
const assetsDir = fileURLToPath(new URL("../../seed-assets", import.meta.url));

const Manifest = z.object({
  chapters: z.array(
    z.object({
      number: z.number().int(),
      title: z.string(),
      words: z.array(
        z.object({
          text: z.string(),
          image: z.object({
            file: z.string(),
            license: z.string(),
            author: z.string(),
            sourceUrl: z.string(),
            attribution: z.string(),
          }),
          audio: z.object({ file: z.string() }),
        }),
      ),
    }),
  ),
});

const MIME: Record<string, string> = { ".svg": "image/svg+xml", ".mp3": "audio/mpeg" };

type AssetMeta = Pick<typeof assets.$inferInsert, "license" | "author" | "sourceUrl" | "attributionText">;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The seed is demo content; on prod it runs only when asked for explicitly. */
export function seedAllowed(env: string, argv: readonly string[]): boolean {
  return env !== "prod" || argv.includes("--allow-prod");
}

async function storeAsset(db: Db | Tx, mediaDir: string, file: string, kind: "image" | "audio", meta: AssetMeta) {
  const ext = extname(file);
  const fileName = await storeMediaFile(mediaDir, await readFile(join(assetsDir, file)), ext.slice(1));
  const [existing] = await db.select().from(assets).where(eq(assets.fileName, fileName));
  if (existing) return existing.id;
  const [row] = await db
    .insert(assets)
    .values({ kind, source: "seed", fileName, mime: MIME[ext] ?? "application/octet-stream", ...meta })
    .returning({ id: assets.id });
  return (row as { id: number }).id;
}

/** Idempotent: chapters whose number already exists are skipped. Returns what was inserted. */
export async function seed(db: Db, mediaDir: string): Promise<{ chapters: number; words: number }> {
  const manifest = Manifest.parse(JSON.parse(await readFile(join(assetsDir, "manifest.json"), "utf8")));
  const inserted = { chapters: 0, words: 0 };
  for (const ch of manifest.chapters) {
    const [exists] = await db.select({ id: chapters.id }).from(chapters).where(eq(chapters.number, ch.number));
    if (exists) {
      // Rows are already there, but the media volume may be new or emptied: restore the files.
      for (const w of ch.words) {
        for (const file of [w.image.file, w.audio.file]) {
          await storeMediaFile(mediaDir, await readFile(join(assetsDir, file)), extname(file).slice(1));
        }
      }
      continue;
    }
    // One transaction per chapter: a failure (e.g. the media volume) leaves no half chapter behind.
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(chapters)
        .values({ number: ch.number, title: ch.title, sortOrder: ch.number, status: "published" })
        .returning({ id: chapters.id });
      const chapterId = (row as { id: number }).id;
      for (const [i, w] of ch.words.entries()) {
        const imageAssetId = await storeAsset(tx, mediaDir, w.image.file, "image", {
          license: w.image.license,
          author: w.image.author,
          sourceUrl: w.image.sourceUrl,
          attributionText: w.image.attribution,
        });
        const audioAssetId = await storeAsset(tx, mediaDir, w.audio.file, "audio", {});
        await tx
          .insert(words)
          .values({ chapterId, text: w.text, status: "approved", imageAssetId, audioAssetId, sortOrder: i });
        inserted.words++;
      }
    });
    inserted.chapters++;
  }
  return inserted;
}
