import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { ImageHit, ImageSource } from "./image-source.js";

// ../../seed-assets resolves to apps/server/seed-assets from both src/ai and dist/ai.
const seedDir = fileURLToPath(new URL("../../seed-assets/", import.meta.url));

interface Manifest {
  chapters: {
    words: {
      text: string;
      image: {
        file: string;
        license: string;
        author: string | null;
        sourceUrl: string | null;
        attribution: string | null;
      };
    }[];
  }[];
}

/** The mock search: a hit only for a word that has a picture in seed-assets. */
export function seedImageSource(): ImageSource {
  const manifest = JSON.parse(readFileSync(`${seedDir}manifest.json`, "utf8")) as Manifest;
  const byWord = new Map(manifest.chapters.flatMap((c) => c.words).map((w) => [w.text.toLowerCase(), w]));
  return {
    async search(query) {
      const w = byWord.get(query.trim().toLowerCase());
      if (!w) return [];
      const hit: ImageHit = {
        source: "seed",
        title: w.text,
        thumbUrl: w.image.file,
        sourceUrl: w.image.sourceUrl,
        license: w.image.license,
        author: w.image.author,
        attribution: w.image.attribution,
      };
      return [hit];
    },
    async download(hit) {
      return new Uint8Array(await readFile(`${seedDir}${hit.thumbUrl}`));
    },
  };
}
