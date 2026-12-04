// Where candidate pictures come from: Openverse + Wikimedia Commons (prod) or seed-assets (mock).

export interface ImageHit {
  source: "openverse" | "wikimedia" | "seed";
  title: string;
  thumbUrl: string;
  sourceUrl: string | null;
  license: string;
  author: string | null;
  attribution: string | null;
}

export interface ImageSource {
  search(query: string): Promise<ImageHit[]>;
  download(hit: ImageHit): Promise<Uint8Array>;
}

/** Wikimedia asks for a descriptive User-Agent; no e-mail, the repository is the contact. */
export const USER_AGENT = "EnglishKidsApp (+https://github.com/r4vk/EnglishKidsApp)";

/**
 * Only free licences that allow use without restrictions on purpose or changes (spec 7.3):
 * CC0, public domain, CC BY, CC BY-SA. Anything else — NC, ND, GFDL, fair use, unknown — is null.
 */
export function normalizeLicense(raw: string, version?: string | null): string | null {
  const r = raw.trim().toLowerCase();
  if (r === "" || /(^|[\s-])(nc|nd)($|[\s-])|gfdl/.test(r)) return null;
  if (r.startsWith("cc0") || r === "cc-zero") return "CC0 1.0";
  if (r === "pdm" || r === "pd" || r.startsWith("pd-") || r.startsWith("public domain")) return "Public Domain";
  const m = /^(?:cc[\s-])?(by(?:-sa)?)(?:[\s-](\d\.\d)(.*))?$/.exec(r);
  if (!m) return null;
  const ver = m[2] ?? version ?? null;
  const rest = (m[3] ?? "").trim();
  return ["CC", (m[1] as string).toUpperCase(), ver, rest].filter(Boolean).join(" ");
}
