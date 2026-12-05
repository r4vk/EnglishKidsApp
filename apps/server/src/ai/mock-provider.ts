import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { AiProvider } from "./provider.js";

// ../../seed-assets resolves to apps/server/seed-assets from both src/ai and dist/ai.
const seedDir = fileURLToPath(new URL("../../seed-assets/", import.meta.url));

const shape = (fill: string, stroke: string) =>
  new TextEncoder().encode(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">` +
      `<rect width="512" height="512" fill="#ffffff"/>` +
      `<circle cx="256" cy="256" r="180" fill="${fill}" stroke="${stroke}" stroke-width="16"/></svg>`,
  );

/** A few words both ways, so dev and E2E show real-looking translations. */
const DICTIONARY: Record<string, string> = {
  kot: "cat",
  pies: "dog",
  jabłko: "apple",
  ryba: "fish",
  ptak: "bird",
  banan: "banana",
  pomarańcza: "orange",
  piórnik: "pencil case",
};
const REVERSE = Object.fromEntries(Object.entries(DICTIONARY).map(([pl, en]) => [en, pl]));

/** Deterministic and offline: dev, CI and E2E run the whole pipeline without OpenAI. Costs nothing. */
export function mockProvider(): AiProvider {
  return {
    async depict({ word }) {
      return { scene: `a ${word}`, query: word };
    },
    async scoreImage({ word, title }) {
      const match = title.toLowerCase().includes(word.toLowerCase());
      return match
        ? { score: 9, reason: "Atrapa: tytuł pasuje do słowa." }
        : { score: 2, reason: "Atrapa: tytuł nie pasuje do słowa." };
    },
    async generateImages() {
      return [shape("#f6c945", "#c9971c"), shape("#7cc6f2", "#2f86c0")];
    },
    async translate({ text, from }) {
      const known = (from === "pl" ? DICTIONARY : REVERSE)[text.toLowerCase()];
      return known ?? `${text}-${from === "pl" ? "en" : "pl"}`;
    },
    async speak(text) {
      const own = `${seedDir}${text.toLowerCase()}.mp3`;
      return new Uint8Array(await readFile(existsSync(own) ? own : `${seedDir}apple.mp3`));
    },
  };
}
