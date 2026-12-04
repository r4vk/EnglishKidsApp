import type { ContentBundle } from "@ek/shared/public";
import { isAdminPath } from "../admin/paths.js";

export type Route = "shell-asset" | "content" | "media" | "navigation" | "passthrough";

type RequestInfo = { url: string; method: string; mode: RequestMode; hasRange: boolean };

/** Decides how the service worker handles a request (spec 6.5). Pure, so it is unit-tested. */
export function routeRequest(req: RequestInfo, origin: string): Route {
  const url = new URL(req.url);
  if (url.origin !== origin || req.method !== "GET" || req.hasRange) return "passthrough";
  if (url.pathname.startsWith("/assets/")) return "shell-asset";
  if (url.pathname === "/api/content") return "content";
  if (url.pathname.startsWith("/media/")) return "media";
  // Admin pages always go to the network, so Cloudflare Access can redirect to its login.
  if (req.mode === "navigate") return isAdminPath(url.pathname) ? "passthrough" : "navigation";
  return "passthrough";
}

/**
 * What to do with a network answer for /api/content. A server error or a 200 that is not JSON (a proxy's
 * error page) must not replace the last good bundle; the child gets that bundle instead.
 */
export function contentDecision(status: number, contentType: string | null): "store" | "fallback" | "pass" {
  if (status >= 500) return "fallback";
  if (status !== 200) return "pass";
  return contentType?.includes("application/json") ? "store" : "fallback";
}

/** A page load that hits a server error gets the cached app shell, which then works from cached content. */
export function navigationFallback(status: number): boolean {
  return status >= 500;
}

/** Cached media paths the current bundle no longer references, so the device cache does not grow forever. */
export function mediaToPrune(cachedPaths: readonly string[], bundle: ContentBundle): string[] {
  const used = new Set<string>();
  for (const ch of bundle.chapters) {
    if (ch.coverImageUrl) used.add(ch.coverImageUrl);
    for (const w of ch.words) {
      used.add(w.imageUrl);
      used.add(w.audioUrl);
    }
  }
  return cachedPaths.filter((p) => p.startsWith("/media/") && !used.has(p));
}
