import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import type { Context } from "hono";
import { Hono } from "hono";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};
const RESERVED = ["/api/", "/media/", "/healthz"];

/** Serves the built SPA: real files by path, every other route falls back to index.html. */
export function spaRoutes(webDir: string): Hono {
  const root = resolve(webDir);

  const sendFile = async (c: Context, relPath: string, cache: string) => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(relPath);
    } catch {
      return c.notFound();
    }
    const full = resolve(root, `.${sep}${decoded}`);
    if (full !== root && !full.startsWith(root + sep)) return c.notFound();
    try {
      const body = await readFile(full);
      c.header("Content-Type", MIME[extname(full)] ?? "application/octet-stream");
      c.header("Cache-Control", cache);
      return c.body(new Uint8Array(body));
    } catch {
      return c.notFound();
    }
  };

  return new Hono().get("*", async (c) => {
    const path = c.req.path;
    if (RESERVED.some((p) => path === p.replace(/\/$/, "") || path.startsWith(p))) return c.notFound();
    if (extname(path) !== "") {
      if (path.startsWith("/assets/")) return sendFile(c, path, "public, max-age=31536000, immutable");
      // The browser must always see the newest service worker, or a broken one could stick around.
      if (path === "/sw.js") return sendFile(c, path, "no-cache");
      const res = await sendFile(c, path, "public, max-age=3600");
      // A client route may contain a dot (e.g. a word "v1.2"); a page request then still gets the app.
      const wantsPage = (c.req.header("accept") ?? "").includes("text/html");
      if (res.status === 404 && wantsPage) return sendFile(c, "/index.html", "no-cache");
      return res;
    }
    return sendFile(c, "/index.html", "no-cache");
  });
}
