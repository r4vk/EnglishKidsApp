import type { ChapterWordsResponse, Credit, PublicChapter, PublicWord } from "@ek/shared";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "./db/client.js";
import { assets, chapters, words } from "./db/schema.js";

export const mediaUrl = (fileName: string) => `/media/${fileName}`;

const MIN_VISIBLE_WORDS = 2;
const MAX_EXTRAS = 6;

const image = alias(assets, "image");
const audio = alias(assets, "audio");

/** Every visible word (approved, with image and audio) of every published chapter. */
async function loadVisibleWords(db: Db) {
  return db
    .select({
      chapterId: chapters.id,
      chapterNumber: chapters.number,
      chapterTitle: chapters.title,
      chapterSort: chapters.sortOrder,
      coverWordId: chapters.coverWordId,
      wordId: words.id,
      text: words.text,
      imageFile: image.fileName,
      audioFile: audio.fileName,
      imageAssetId: image.id,
      license: image.license,
      author: image.author,
      sourceUrl: image.sourceUrl,
      attributionText: image.attributionText,
    })
    .from(words)
    .innerJoin(chapters, eq(words.chapterId, chapters.id))
    .innerJoin(image, eq(words.imageAssetId, image.id))
    .innerJoin(audio, eq(words.audioAssetId, audio.id))
    .where(
      and(
        eq(chapters.status, "published"),
        eq(words.status, "approved"),
        isNotNull(words.imageAssetId),
        isNotNull(words.audioAssetId),
      ),
    )
    .orderBy(asc(chapters.sortOrder), asc(chapters.number), asc(words.sortOrder), asc(words.id));
}

type VisibleRow = Awaited<ReturnType<typeof loadVisibleWords>>[number];

const toPublicWord = (r: VisibleRow): PublicWord => ({
  id: r.wordId,
  text: r.text,
  imageUrl: mediaUrl(r.imageFile),
  audioUrl: mediaUrl(r.audioFile),
});

/** Visible words grouped by chapter, keeping only chapters that reach the minimum. */
async function visibleChapters(db: Db): Promise<Map<number, VisibleRow[]>> {
  const grouped = new Map<number, VisibleRow[]>();
  for (const row of await loadVisibleWords(db)) {
    const list = grouped.get(row.chapterId) ?? [];
    list.push(row);
    grouped.set(row.chapterId, list);
  }
  for (const [id, list] of grouped) if (list.length < MIN_VISIBLE_WORDS) grouped.delete(id);
  return grouped;
}

export async function listVisibleChapters(db: Db): Promise<PublicChapter[]> {
  return [...(await visibleChapters(db)).values()].map((list) => {
    const first = list[0] as VisibleRow;
    const cover = list.find((r) => r.wordId === first.coverWordId) ?? first;
    return {
      id: first.chapterId,
      number: first.chapterNumber,
      title: first.chapterTitle,
      coverImageUrl: mediaUrl(cover.imageFile),
      wordCount: list.length,
    };
  });
}

export async function getVisibleChapterWords(db: Db, chapterId: number): Promise<ChapterWordsResponse | null> {
  const grouped = await visibleChapters(db);
  const own = grouped.get(chapterId);
  if (!own) return null;
  const extras = [...grouped.entries()]
    .filter(([id]) => id !== chapterId)
    .flatMap(([, list]) => list)
    .sort((a, b) => a.wordId - b.wordId)
    .slice(0, MAX_EXTRAS)
    .map(toPublicWord);
  return { words: own.map(toPublicWord), extras };
}

export async function listCredits(db: Db): Promise<Credit[]> {
  const seen = new Set<number>();
  const credits: Credit[] = [];
  for (const list of (await visibleChapters(db)).values()) {
    for (const r of list) {
      if (r.license === null || seen.has(r.imageAssetId)) continue;
      seen.add(r.imageAssetId);
      credits.push({
        imageUrl: mediaUrl(r.imageFile),
        author: r.author,
        license: r.license,
        sourceUrl: r.sourceUrl,
        attributionText: r.attributionText,
      });
    }
  }
  return credits;
}
