import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Hono } from "hono";

const MEDIA_NAME = /^[a-f0-9]{64}\.(webp|png|svg|jpg|mp3|ogg)$/;
const MIME: Record<string, string> = {
  webp: "image/webp",
  png: "image/png",
  svg: "image/svg+xml",
  jpg: "image/jpeg",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
};

/** Content-addressed media: strict file-name allowlist, so no path can escape mediaDir. */
export function mediaRoutes(mediaDir: string): Hono {
  const root = resolve(mediaDir);
  return new Hono().get("/media/:file", async (c) => {
    const file = c.req.param("file");
    const match = MEDIA_NAME.exec(file);
    if (!match) return c.text("Not found", 404);
    let body: Buffer;
    try {
      body = await readFile(join(root, file));
    } catch {
      return c.text("Not found", 404);
    }
    const ext = match[1] as string;
    c.header("Content-Type", MIME[ext] as string);
    c.header("Cache-Control", "public, max-age=31536000, immutable");
    c.header("X-Content-Type-Options", "nosniff");
    if (ext === "svg") c.header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
    return c.body(new Uint8Array(body));
  });
}
