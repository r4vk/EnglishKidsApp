// Records the child app's Polish voice prompts with OpenAI (gpt-4o-mini-tts, voice fable: the same voice that
// says the English words) as MP3 files, a touch faster than the default pace.
// Run by the owner where the key lives (e.g. inside the worker container); the files are then committed to
// src/assets/prompts/. No dependencies. The key is read from a file and only ever sent in a request header.
//   node make-prompts.mjs <output dir> [prompt id ...]   (no ids: all of them)
// Env: OPENAI_API_KEY_FILE (default /run/secrets/openai_api_key), EK_PROMPTS_TTS_MODEL, EK_PROMPTS_TTS_VOICE,
// EK_PROMPTS_TTS_SPEED (default 1.1).
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const out = process.argv[2];
if (!out) {
  console.error("usage: node make-prompts.mjs <output dir>");
  process.exit(2);
}
const keyFile = process.env.OPENAI_API_KEY_FILE ?? "/run/secrets/openai_api_key";
const key = (await readFile(keyFile, "utf8")).trim();
const model = process.env.EK_PROMPTS_TTS_MODEL ?? "gpt-4o-mini-tts";
const voice = process.env.EK_PROMPTS_TTS_VOICE ?? "fable";
const speed = Number(process.env.EK_PROMPTS_TTS_SPEED ?? "1.1");
const instructions =
  "Mów po polsku, ciepło i wyraźnie, w żywym, naturalnym tempie, jak przyjazna nauczycielka do sześcioletniego dziecka.";

/** File name (without .mp3) → what the child hears. Keep in step with src/audio/prompts.ts. */
const PROMPTS = {
  "pick-chapter": "Wybierz jeden rozdział albo kilka. Potem dotknij strzałki.",
  "pick-exercise": "Wybierz ćwiczenia. Potem dotknij strzałki.",
  "yes-no": "Posłuchaj. Czy to słowo pasuje do obrazka?",
  "snd-img": "Posłuchaj i dotknij obrazka.",
  "snd-txt": "Posłuchaj i dotknij napisu.",
  "img-txt": "Popatrz na obrazek i dotknij pasującego napisu.",
  "txt-img": "Popatrz na napis i dotknij pasującego obrazka.",
  "pick-sound": "Posłuchaj głośników i wybierz ten, który pasuje.",
  "match-img-txt": "Połącz obrazki z napisami.",
  "match-img-snd": "Posłuchaj głośników i połącz je z obrazkami.",
  bravo: "Brawo!",
};

/** An MP3 starts with an ID3 tag or an MPEG frame sync (11 set bits). */
const isMp3 = (b) =>
  b.length > 1000 && ((b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0));

const only = process.argv.slice(3);
for (const [id, input] of Object.entries(PROMPTS)) {
  if (only.length > 0 && !only.includes(id)) continue;
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, voice, input, instructions, speed, response_format: "mp3" }),
  });
  if (!res.ok) {
    console.error(`${id}: OpenAI ${res.status}`);
    process.exit(1);
  }
  const mp3 = Buffer.from(await res.arrayBuffer());
  if (!isMp3(mp3)) {
    console.error(`${id}: the answer is not an MP3`);
    process.exit(1);
  }
  await writeFile(join(out, `${id}.mp3`), mp3);
  console.log(`${id}.mp3 ${mp3.length} B`);
}
