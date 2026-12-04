import { type ImageHit, type ImageSource, USER_AGENT } from "./image-source.js";
import { searchOpenverse } from "./openverse.js";
import { AiError } from "./provider.js";
import { searchWikimedia } from "./wikimedia.js";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
/** Thumbnails come only from these hosts (Openverse's thumbnail proxy and Wikimedia's file server). */
export const ALLOWED_IMAGE_HOSTS = ["api.openverse.org", "upload.wikimedia.org"];

/** The worker fetches URLs that come from search results; only https on the image hosts is allowed. */
function allowedImageUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AiError("Pobieranie obrazka: zły adres");
  }
  if (url.protocol !== "https:" || !ALLOWED_IMAGE_HOSTS.includes(url.hostname))
    throw new AiError(`Pobieranie obrazka: niedozwolony adres ${url.hostname}`);
  return url.href;
}

/** Reads the body but gives up as soon as it passes `max` bytes, whatever content-length said. */
async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      // Not awaited: a tee'd body (a cloned Response) settles cancel only once every branch is cancelled.
      reader.cancel().catch(() => {});
      throw new AiError("Pobieranie obrazka: plik za duży");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Openverse and Wikimedia Commons together; one of them being down only costs its results. */
export function webImageSource(opts: { fetch?: typeof fetch; perSource?: number } = {}): ImageSource {
  const doFetch = opts.fetch ?? fetch;
  const limit = opts.perSource ?? 10;
  return {
    async search(query) {
      const results = await Promise.allSettled([
        searchOpenverse(doFetch, query, limit),
        searchWikimedia(doFetch, query, limit),
      ]);
      const ok = results.filter((r): r is PromiseFulfilledResult<ImageHit[]> => r.status === "fulfilled");
      if (ok.length === 0) throw new AiError("Wyszukiwarki obrazków nie odpowiadają");
      return ok.flatMap((r) => r.value);
    },
    async download(hit) {
      let url = allowedImageUrl(hit.thumbUrl);
      for (let hop = 0; ; hop++) {
        const res = await doFetch(url, {
          headers: { "user-agent": USER_AGENT },
          redirect: "manual",
          signal: AbortSignal.timeout(15_000),
        });
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get("location");
          if (!location || hop >= MAX_REDIRECTS) throw new AiError("Pobieranie obrazka: zbyt wiele przekierowań");
          url = allowedImageUrl(new URL(location, url).href);
          continue;
        }
        if (res.status !== 200) throw new AiError(`Pobieranie obrazka: HTTP ${res.status}`);
        if (!(res.headers.get("content-type") ?? "").startsWith("image/"))
          throw new AiError("Pobieranie obrazka: to nie jest obrazek");
        if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES)
          throw new AiError("Pobieranie obrazka: plik za duży");
        return readCapped(res, MAX_BYTES);
      }
    },
  };
}
