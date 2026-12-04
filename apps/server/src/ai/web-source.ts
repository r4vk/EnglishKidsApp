import { type ImageHit, type ImageSource, USER_AGENT } from "./image-source.js";
import { searchOpenverse } from "./openverse.js";
import { AiError } from "./provider.js";
import { searchWikimedia } from "./wikimedia.js";

const MAX_BYTES = 5 * 1024 * 1024;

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
      const res = await doFetch(hit.thumbUrl, {
        headers: { "user-agent": USER_AGENT },
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status !== 200) throw new AiError(`Pobieranie obrazka: HTTP ${res.status}`);
      if (!(res.headers.get("content-type") ?? "").startsWith("image/"))
        throw new AiError("Pobieranie obrazka: to nie jest obrazek");
      if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES)
        throw new AiError("Pobieranie obrazka: plik za duży");
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > MAX_BYTES) throw new AiError("Pobieranie obrazka: plik za duży");
      return bytes;
    },
  };
}
