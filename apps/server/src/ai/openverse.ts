import { type ImageHit, normalizeLicense, USER_AGENT } from "./image-source.js";

interface OpenverseImage {
  title?: string | null;
  thumbnail?: string | null;
  foreign_landing_url?: string | null;
  license?: string | null;
  license_version?: string | null;
  creator?: string | null;
  attribution?: string | null;
}

export async function searchOpenverse(doFetch: typeof fetch, query: string, limit: number): Promise<ImageHit[]> {
  const url = new URL("https://api.openverse.org/v1/images/");
  url.searchParams.set("q", query);
  url.searchParams.set("license", "cc0,pdm,by,by-sa");
  url.searchParams.set("page_size", String(limit));
  const res = await doFetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Openverse HTTP ${res.status}`);
  const data = (await res.json()) as { results?: OpenverseImage[] };
  const hits: ImageHit[] = [];
  for (const r of data.results ?? []) {
    const license = normalizeLicense(r.license ?? "", r.license_version);
    if (!license || !r.thumbnail) continue;
    hits.push({
      source: "openverse",
      title: r.title ?? "",
      thumbUrl: r.thumbnail,
      sourceUrl: r.foreign_landing_url ?? null,
      license,
      author: r.creator ?? null,
      attribution: r.attribution ?? null,
    });
  }
  return hits;
}
