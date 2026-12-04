import { type ImageHit, normalizeLicense, USER_AGENT } from "./image-source.js";

const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/svg+xml", "image/webp"]);

interface CommonsPage {
  title?: string;
  imageinfo?: {
    thumburl?: string;
    descriptionurl?: string;
    mime?: string;
    extmetadata?: { LicenseShortName?: { value?: string }; Artist?: { value?: string } };
  }[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** Commons puts HTML (links, spans) in the Artist field. */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITIES[e] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function searchWikimedia(doFetch: typeof fetch, query: string, limit: number): Promise<ImageHit[]> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  for (const [k, v] of Object.entries({
    action: "query",
    generator: "search",
    gsrsearch: query,
    gsrnamespace: "6",
    gsrlimit: String(limit),
    prop: "imageinfo",
    iiprop: "url|extmetadata|mime",
    iiurlwidth: "512",
    format: "json",
    origin: "*",
  }))
    url.searchParams.set(k, v);
  const res = await doFetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Wikimedia HTTP ${res.status}`);
  const data = (await res.json()) as { query?: { pages?: Record<string, CommonsPage> } };
  const hits: ImageHit[] = [];
  for (const page of Object.values(data.query?.pages ?? {})) {
    const info = page.imageinfo?.[0];
    if (!info?.thumburl || !IMAGE_MIME.has(info.mime ?? "")) continue;
    const license = normalizeLicense(info.extmetadata?.LicenseShortName?.value ?? "");
    if (!license) continue;
    const author = plainText(info.extmetadata?.Artist?.value ?? "") || null;
    hits.push({
      source: "wikimedia",
      title: (page.title ?? "").replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, ""),
      thumbUrl: info.thumburl,
      sourceUrl: info.descriptionurl ?? null,
      license,
      author,
      attribution: `${author ?? "Unknown author"}, ${license}, via Wikimedia Commons`,
    });
  }
  return hits;
}
