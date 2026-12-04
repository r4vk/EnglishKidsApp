import { sql } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import sharp, { type Metadata } from "sharp";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { assets } from "../db/schema.js";
import { storeMediaFile } from "../media-store.js";
import { setWordAssets, wordRow } from "../word-assets.js";
import type { AdminEnv } from "./auth.js";
import { HttpError, idParam } from "./http.js";
import type { AdminDeps } from "./routes.js";

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const AUDIO_MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_MAX_SIDE = 512;
const FORM_OVERHEAD = 64 * 1024;
const IMAGE_FORMATS = new Set(["jpeg", "png", "webp", "gif", "svg"]);

export class UnsupportedMedia extends Error {}

/** Recognises the picture by its content (not its name), turns it upright and stores it as WebP ≤ 512 px. */
export async function processImage(bytes: Uint8Array): Promise<{ webp: Uint8Array; width: number; height: number }> {
  const input = (density?: number) => sharp(bytes, { limitInputPixels: 40_000_000, density });
  let meta: Metadata;
  try {
    meta = await input().metadata();
  } catch {
    throw new UnsupportedMedia();
  }
  if (!meta.format || !IMAGE_FORMATS.has(meta.format)) throw new UnsupportedMedia();
  // A vector picture has no real size (OpenMoji is 72 px): render it at full size instead of a thumbnail.
  const side = Math.max(meta.width ?? 0, meta.height ?? 0);
  const density = meta.format === "svg" && side > 0 ? Math.min(2400, (72 * IMAGE_MAX_SIDE) / side) : undefined;
  const { data, info } = await input(density)
    .rotate()
    .resize({ width: IMAGE_MAX_SIDE, height: IMAGE_MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { webp: new Uint8Array(data), width: info.width, height: info.height };
}

/** MP3 starts with an ID3 tag or an MPEG frame sync (11 set bits). */
export function isMp3(bytes: Uint8Array): boolean {
  if (bytes.length < 3) return false;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true;
  return bytes[0] === 0xff && ((bytes[1] as number) & 0xe0) === 0xe0;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

const ImageMeta = z.object({
  license: optionalText(100),
  author: optionalText(200),
  // Rendered as a link on the credits page, so only web links.
  sourceUrl: optionalText(500).refine((v) => v === null || /^https?:\/\//i.test(v), "must be an http(s) link"),
});

const limit = (bytes: number) =>
  bodyLimit({ maxSize: bytes + FORM_OVERHEAD, onError: (c) => c.json({ error: "too_large" }, 413) });

async function formFile(c: Context, maxBytes: number) {
  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File)) throw new HttpError(400, "invalid");
  if (file.size > maxBytes) throw new HttpError(413, "too_large");
  return { form, bytes: new Uint8Array(await file.arrayBuffer()) };
}

/**
 * Same bytes = same file name, so the asset row is reused. Licence fields sent with this upload replace the
 * stored ones; fields left empty keep them, so re-uploading a picture cannot silently drop an attribution.
 */
export async function upsertAsset(db: Db, values: typeof assets.$inferInsert): Promise<number> {
  const [row] = await db
    .insert(assets)
    .values(values)
    .onConflictDoUpdate({
      target: assets.fileName,
      set: {
        license: sql`coalesce(excluded.license, ${assets.license})`,
        author: sql`coalesce(excluded.author, ${assets.author})`,
        sourceUrl: sql`coalesce(excluded.source_url, ${assets.sourceUrl})`,
      },
    })
    .returning({ id: assets.id });
  return (row as { id: number }).id;
}

export function uploadRoutes({ db, content, config }: AdminDeps): Hono<AdminEnv> {
  return new Hono<AdminEnv>()
    .post("/words/:id/image", limit(IMAGE_MAX_BYTES), async (c) => {
      const id = idParam(c, "id");
      const { form, bytes } = await formFile(c, IMAGE_MAX_BYTES);
      const meta = ImageMeta.safeParse({
        license: form.license ?? undefined,
        author: form.author ?? undefined,
        sourceUrl: form.sourceUrl ?? undefined,
      });
      if (!meta.success) throw new HttpError(400, "invalid", meta.error.issues);
      let image: Awaited<ReturnType<typeof processImage>>;
      try {
        image = await processImage(bytes);
      } catch (e) {
        if (e instanceof UnsupportedMedia) throw new HttpError(415, "unsupported_media");
        throw e;
      }
      await wordRow(db, id); // 404 before anything is written; the approval stays until the file is stored
      const fileName = await storeMediaFile(config.mediaDir, image.webp, "webp");
      const assetId = await upsertAsset(db, {
        kind: "image",
        source: "upload",
        fileName,
        mime: "image/webp",
        width: image.width,
        height: image.height,
        ...meta.data,
      });
      const word = await setWordAssets(db, id, { imageAssetId: assetId });
      content.invalidate();
      return c.json(word);
    })
    .post("/words/:id/audio", limit(AUDIO_MAX_BYTES), async (c) => {
      const id = idParam(c, "id");
      const { bytes } = await formFile(c, AUDIO_MAX_BYTES);
      if (!isMp3(bytes)) throw new HttpError(415, "unsupported_media");
      await wordRow(db, id);
      const fileName = await storeMediaFile(config.mediaDir, bytes, "mp3");
      const assetId = await upsertAsset(db, { kind: "audio", source: "upload", fileName, mime: "audio/mpeg" });
      const word = await setWordAssets(db, id, { audioAssetId: assetId });
      content.invalidate();
      return c.json(word);
    });
}
