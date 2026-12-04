// Records the sample chapters' word pronunciations (seed-assets/*.mp3) with OpenAI, the same model, voice and
// instructions the AI worker uses for real words. The mock AI provider also serves these files.
// Run by the owner where the key lives (e.g. inside the worker container); the files are then committed.
//   node make-seed-audio.mjs <output dir>
// Env: OPENAI_API_KEY_FILE (default /run/secrets/openai_api_key), EK_OPENAI_TTS_MODEL, EK_OPENAI_TTS_VOICE.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const out = process.argv[2];
if (!out) {
  console.error("usage: node make-seed-audio.mjs <output dir>");
  process.exit(2);
}
const key = (await readFile(process.env.OPENAI_API_KEY_FILE ?? "/run/secrets/openai_api_key", "utf8")).trim();
const model = process.env.EK_OPENAI_TTS_MODEL ?? "gpt-4o-mini-tts";
const voice = process.env.EK_OPENAI_TTS_VOICE ?? "fable";
// Keep in step with SPEAK_INSTRUCTIONS in src/ai/openai-provider.ts.
const instructions =
  "Speak in a clear, friendly British English accent, slowly and warmly, for a six-year-old learning English. " +
  "Say only the given word or phrase, nothing else.";
const WORDS = ["cat", "dog", "fish", "bird", "apple", "banana", "orange"];

/** An MP3 starts with an ID3 tag or an MPEG frame sync (11 set bits). */
const isMp3 = (b) =>
  b.length > 1000 && ((b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0));

for (const word of WORDS) {
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, voice, input: word, instructions, response_format: "mp3" }),
  });
  if (!res.ok) {
    console.error(`${word}: OpenAI ${res.status}`);
    process.exit(1);
  }
  const mp3 = Buffer.from(await res.arrayBuffer());
  if (!isMp3(mp3)) {
    console.error(`${word}: the answer is not an MP3`);
    process.exit(1);
  }
  await writeFile(join(out, `${word}.mp3`), mp3);
  console.log(`${word}.mp3 ${mp3.length} B`);
}
