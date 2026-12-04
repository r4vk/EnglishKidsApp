import { eq, max } from "drizzle-orm";
import { isMp3, processImage, upsertAsset } from "../admin/uploads.js";
import type { Db } from "../db/client.js";
import { type assets, candidates, words } from "../db/schema.js";
import { storeMediaFile } from "../media-store.js";
import { setWordAssets } from "../word-assets.js";
import type { ImageSource } from "./image-source.js";
import { AiError, type AiProvider, type Meter } from "./provider.js";
import { type ClaimedJob, enqueue } from "./queue.js";

// What each job does (spec 7.3, 7.4). Jobs never touch the files of an approved word: approval belongs
// to the admin, and this keeps the children's content unchanged without telling the app process.

export interface JobDeps {
  db: Db;
  mediaDir: string;
  ai: AiProvider;
  images: ImageSource;
}

export const SCORE_THRESHOLD = 6;
export const MAX_CANDIDATES = 4;
const AI_ATTRIBUTION = "Ilustracja wygenerowana przez AI (OpenAI)";
const AI_REASON = "Wygenerowany przez AI";

type WordRow = typeof words.$inferSelect;

async function currentWord(db: Db, id: number): Promise<WordRow | undefined> {
  const [row] = await db.select().from(words).where(eq(words.id, id));
  return row;
}

type Picture = Awaited<ReturnType<typeof processImage>>;
type ImageMeta = Pick<typeof assets.$inferInsert, "source" | "license" | "author" | "sourceUrl" | "attributionText">;

async function storeImage(db: Db, mediaDir: string, pic: Picture, meta: ImageMeta): Promise<number> {
  const fileName = await storeMediaFile(mediaDir, pic.webp, "webp");
  return upsertAsset(db, {
    kind: "image",
    fileName,
    mime: "image/webp",
    width: pic.width,
    height: pic.height,
    ...meta,
  });
}

/** Gives the word a picture if it has none and the admin has not approved it yet. */
async function offerImage(db: Db, wordId: number, assetId: number): Promise<void> {
  const word = await currentWord(db, wordId);
  if (word && word.imageAssetId === null && word.status !== "approved")
    await setWordAssets(db, wordId, { imageAssetId: assetId });
}

async function findImages({ db, mediaDir, ai, images }: JobDeps, word: WordRow, meter: Meter): Promise<void> {
  const hits = await images.search(word.text);
  const scored = [];
  for (const hit of hits) {
    let pic: Picture;
    try {
      pic = await processImage(await images.download(hit));
    } catch {
      continue; // one bad result (404, not a picture, too big) does not spoil the search
    }
    const { score, reason } = await ai.scoreImage(
      { word: word.text, hint: word.aiHint, title: hit.title, image: pic.webp, mime: "image/webp" },
      meter,
    );
    scored.push({ hit, pic, score, reason });
  }
  // The admin may have changed the text meanwhile; that change queued a new search already.
  const now = await currentWord(db, word.id);
  if (!now || now.text !== word.text) return;
  const best = scored
    .filter((s) => s.score >= SCORE_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CANDIDATES);

  await db.delete(candidates).where(eq(candidates.wordId, word.id));
  if (best.length === 0) {
    await enqueue(db, "generate_image", word.id);
    return;
  }
  const assetIds: number[] = [];
  for (const [rank, s] of best.entries()) {
    const assetId = await storeImage(db, mediaDir, s.pic, {
      source: s.hit.source,
      license: s.hit.license,
      author: s.hit.author,
      sourceUrl: s.hit.sourceUrl,
      attributionText: s.hit.attribution,
    });
    await db.insert(candidates).values({ wordId: word.id, assetId, score: s.score, reason: s.reason, rank });
    assetIds.push(assetId);
  }
  await offerImage(db, word.id, assetIds[0] as number);
}

async function generateImage({ db, mediaDir, ai }: JobDeps, word: WordRow, meter: Meter): Promise<void> {
  const generated = await ai.generateImages({ word: word.text, hint: word.aiHint }, meter);
  const pics = [];
  for (const bytes of generated) pics.push(await processImage(bytes));
  const [last] = await db
    .select({ rank: max(candidates.rank) })
    .from(candidates)
    .where(eq(candidates.wordId, word.id));
  let rank = (last?.rank ?? -1) + 1;
  const assetIds: number[] = [];
  for (const pic of pics) {
    const assetId = await storeImage(db, mediaDir, pic, {
      source: "generated",
      license: null,
      author: null,
      sourceUrl: null,
      attributionText: AI_ATTRIBUTION,
    });
    await db.insert(candidates).values({ wordId: word.id, assetId, score: 0, reason: AI_REASON, rank: rank++ });
    assetIds.push(assetId);
  }
  if (assetIds.length > 0) await offerImage(db, word.id, assetIds[0] as number);
}

async function generateAudio({ db, mediaDir, ai }: JobDeps, word: WordRow, meter: Meter): Promise<void> {
  const text = word.text;
  const bytes = await ai.speak(text, meter);
  if (!isMp3(bytes)) throw new AiError("Nagranie nie jest plikiem MP3");
  const fileName = await storeMediaFile(mediaDir, bytes, "mp3");
  const assetId = await upsertAsset(db, { kind: "audio", source: "tts", fileName, mime: "audio/mpeg" });
  // The admin may have changed the text meanwhile; that change queued a new recording already.
  const now = await currentWord(db, word.id);
  if (now && now.text === text && now.status !== "approved")
    await setWordAssets(db, word.id, { audioAssetId: assetId });
}

export async function runJob(deps: JobDeps, job: ClaimedJob, meter: Meter): Promise<void> {
  if (job.wordId === null) return;
  const word = await currentWord(deps.db, job.wordId);
  if (!word) return;
  if (job.type === "find_images") await findImages(deps, word, meter);
  else if (job.type === "generate_image") await generateImage(deps, word, meter);
  else await generateAudio(deps, word, meter);
}
