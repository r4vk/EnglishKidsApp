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

/** Parses a single `bytes=` range; returns null when absent or malformed, "unsatisfiable" when out of bounds. */
function parseRange(header: string | undefined, size: number): { start: number; end: number } | "unsatisfiable" | null {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start: number;
  let end: number;
  if (m[1] === "") {
    // suffix range: last N bytes
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return "unsatisfiable";
  return { start, end };
}

/**
 * Content-addressed media: strict file-name allowlist, so no path can escape mediaDir.
 * Supports byte ranges because iOS Safari requests audio with `Range` and expects 206.
 */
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
    c.header("Accept-Ranges", "bytes");
    if (ext === "svg") c.header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
    const range = parseRange(c.req.header("range"), body.length);
    if (range === "unsatisfiable") {
      c.header("Content-Range", `bytes */${body.length}`);
      return c.body(null, 416);
    }
    if (range) {
      c.header("Content-Range", `bytes ${range.start}-${range.end}/${body.length}`);
      return c.body(new Uint8Array(body.subarray(range.start, range.end + 1)), 206);
    }
    return c.body(new Uint8Array(body));
  });
}
