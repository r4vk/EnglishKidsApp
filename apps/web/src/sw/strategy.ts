import type { ContentBundle } from "@ek/shared";

export type Route = "shell-asset" | "content" | "media" | "navigation" | "passthrough";

type RequestInfo = { url: string; method: string; mode: RequestMode; hasRange: boolean };

/** Decides how the service worker handles a request (spec 6.5). Pure, so it is unit-tested. */
export function routeRequest(req: RequestInfo, origin: string): Route {
  const url = new URL(req.url);
  if (url.origin !== origin || req.method !== "GET" || req.hasRange) return "passthrough";
  if (url.pathname.startsWith("/assets/")) return "shell-asset";
  if (url.pathname === "/api/content") return "content";
  if (url.pathname.startsWith("/media/")) return "media";
  if (req.mode === "navigate") return "navigation";
  return "passthrough";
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
