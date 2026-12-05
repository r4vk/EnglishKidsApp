import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { processImage } from "../src/admin/uploads.js";
import { openaiProvider } from "../src/ai/openai-provider.js";
import type { Meter } from "../src/ai/provider.js";
import { webImageSource } from "../src/ai/web-source.js";
import { loadConfig } from "../src/config.js";

// Smoke test of the real pipeline for one word, without the database (spec 10: pick the models with a real key).
//   EK_OPENAI_API_KEY=… pnpm --filter @ek/server ai-smoke apple [--pl jabłko] [--skip-image]
// Prints every search hit with its licence and score, saves the files to a temp folder and shows the cost.

const word = process.argv[2];
if (!word || word.startsWith("-")) {
  console.error("Użycie: pnpm --filter @ek/server ai-smoke <słowo> [--pl <po polsku>] [--skip-image]");
  process.exit(2);
}
const config = loadConfig(process.env);
if (!config.openaiApiKey) {
  console.error("Ustaw EK_OPENAI_API_KEY.");
  process.exit(1);
}

const ai = openaiProvider({ apiKey: config.openaiApiKey, config: config.openai });
const images = webImageSource();
const meter: Meter = { usd: 0 };
const out = await mkdtemp(join(tmpdir(), `ek-smoke-${word}-`));
console.log(
  `Modele: ocena ${config.openai.visionModel}, obrazki ${config.openai.imageModel} (${config.openai.imageQuality}), mowa ${config.openai.ttsModel} (${config.openai.ttsMode}, głos ${config.openai.ttsVoice})`,
);

const plAt = process.argv.indexOf("--pl");
const pl = plAt > 0 ? process.argv[plAt + 1] : undefined;
const hint = pl ? `po polsku: ${pl}` : null;
const { scene, query } = await ai.depict({ word, hint }, meter);
console.log(`\nScena: ${scene}\nZapytanie: ${query}`);

const hits = await images.search(query);
console.log(`\nWyniki wyszukiwania: ${hits.length}`);
for (const [i, hit] of hits.entries()) {
  let pic: Awaited<ReturnType<typeof processImage>>;
  try {
    pic = await processImage(await images.download(hit));
  } catch (e) {
    console.log(`  pominięty  ${hit.source}  ${hit.title} (${e instanceof Error ? e.message : "błąd"})`);
    continue;
  }
  const { score, reason } = await ai.scoreImage(
    { word, hint, scene, title: hit.title, image: pic.webp, mime: "image/webp" },
    meter,
  );
  await writeFile(join(out, `hit-${String(i).padStart(2, "0")}-score-${score}.webp`), pic.webp);
  console.log(`  ${score.toFixed(1).padStart(4)}  ${hit.source}  ${hit.license}  ${hit.title} — ${reason}`);
}

if (!process.argv.includes("--skip-image")) {
  const generated = await ai.generateImages({ word, scene }, meter);
  for (const [i, png] of generated.entries()) await writeFile(join(out, `generated-${i + 1}.png`), png);
  console.log(`\nWygenerowane obrazki: ${generated.length}`);
}

await writeFile(join(out, `${word}.mp3`), await ai.speak(word, meter));
console.log(`\nPliki: ${out}`);
console.log(`Koszt (szacunek): $${meter.usd.toFixed(4)}`);
