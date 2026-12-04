/// <reference lib="webworker" />
import type { ContentBundle } from "@ek/shared/public";
import { contentDecision, mediaToPrune, navigationFallback, routeRequest } from "./strategy.js";

// Service worker (spec 6.5): the app shell, the content bundle and all media live in Cache Storage,
// so after the first visit exercises make no network requests and the app also works offline.

declare const self: ServiceWorkerGlobalScope;
declare const __PRECACHE__: string[];
declare const __BUILD_ID__: string;

const SHELL = `ek-shell-${__BUILD_ID__}`;
const CONTENT = "ek-content";
const MEDIA = "ek-media";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(__PRECACHE__))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("ek-shell-") && key !== SHELL) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const route = routeRequest(
    { url: req.url, method: req.method, mode: req.mode, hasRange: req.headers.has("range") },
    self.location.origin,
  );
  if (route === "shell-asset") event.respondWith(cacheFirst(SHELL, req));
  else if (route === "media") event.respondWith(cacheFirst(MEDIA, req));
  else if (route === "navigation") event.respondWith(navigation(req));
  else if (route === "content") event.respondWith(content(req, event));
});

async function cacheFirst(name: string, req: Request): Promise<Response> {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200) await cache.put(req, res.clone());
  return res;
}

async function navigation(req: Request): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(req);
  } catch (e) {
    const shell = await (await caches.open(SHELL)).match("/");
    if (shell) return shell;
    throw e;
  }
  if (!navigationFallback(res.status)) return res;
  return (await (await caches.open(SHELL)).match("/")) ?? res;
}

/**
 * Network-first: the browser revalidates with the ETag (304 → cached body). Offline, a server error or a
 * non-JSON answer → the last known bundle.
 */
async function content(req: Request, event: FetchEvent): Promise<Response> {
  const cache = await caches.open(CONTENT);
  let res: Response;
  try {
    res = await fetch(req);
  } catch (e) {
    const hit = await cache.match("/api/content");
    if (hit) return hit;
    throw e;
  }
  const decision = contentDecision(res.status, res.headers.get("content-type"));
  if (decision === "store") {
    await cache.put("/api/content", res.clone());
    event.waitUntil(prune(res.clone()));
  } else if (decision === "fallback") {
    return (await cache.match("/api/content")) ?? res;
  }
  return res;
}

async function prune(res: Response): Promise<void> {
  const bundle = (await res.json()) as ContentBundle;
  const media = await caches.open(MEDIA);
  const paths = (await media.keys()).map((r) => new URL(r.url).pathname);
  await Promise.all(mediaToPrune(paths, bundle).map((p) => media.delete(p)));
}
