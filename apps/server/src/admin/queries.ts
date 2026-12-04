import type { AdminChapterDetail, AdminChapterSummary, AdminWord } from "@ek/shared";
import { asc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { jobsForWords } from "../ai/queue.js";
import type { Db } from "../db/client.js";
import { assets, candidates, chapters, words } from "../db/schema.js";
import { mediaUrl } from "../visibility.js";
import { isVisible } from "./rules.js";

const image = alias(assets, "image");
const audio = alias(assets, "audio");

async function loadWords(db: Db, chapterIds: number[]) {
  if (chapterIds.length === 0) return [];
  return db
    .select({
      word: words,
      imageFile: image.fileName,
      imageSource: image.source,
      license: image.license,
      author: image.author,
      sourceUrl: image.sourceUrl,
      audioFile: audio.fileName,
    })
    .from(words)
    .leftJoin(image, eq(words.imageAssetId, image.id))
    .leftJoin(audio, eq(words.audioAssetId, audio.id))
    .where(inArray(words.chapterId, chapterIds))
    .orderBy(asc(words.sortOrder), asc(words.id));
}
type WordRow = Awaited<ReturnType<typeof loadWords>>[number];

async function loadCandidates(db: Db, wordIds: number[]) {
  if (wordIds.length === 0) return new Map<number, AdminWord["candidates"]>();
  const rows = await db
    .select({
      c: candidates,
      fileName: assets.fileName,
      source: assets.source,
      license: assets.license,
      author: assets.author,
      sourceUrl: assets.sourceUrl,
    })
    .from(candidates)
    .innerJoin(assets, eq(candidates.assetId, assets.id))
    .where(inArray(candidates.wordId, wordIds))
    .orderBy(asc(candidates.rank), asc(candidates.id));
  const byWord = new Map<number, AdminWord["candidates"]>();
  for (const { c, fileName, ...info } of rows) {
    const list = byWord.get(c.wordId) ?? [];
    list.push({ id: c.id, imageUrl: mediaUrl(fileName), score: c.score, reason: c.reason, ...info });
    byWord.set(c.wordId, list);
  }
  return byWord;
}

function toAdminWord(r: WordRow, cands: AdminWord["candidates"] = [], jobs: AdminWord["jobs"] = []): AdminWord {
  const w = r.word;
  return {
    id: w.id,
    chapterId: w.chapterId,
    text: w.text,
    textPl: w.textPl,
    aiHint: w.aiHint,
    status: w.status,
    sortOrder: w.sortOrder,
    imageUrl: r.imageFile ? mediaUrl(r.imageFile) : null,
    audioUrl: r.audioFile ? mediaUrl(r.audioFile) : null,
    image:
      r.imageFile && r.imageSource
        ? { source: r.imageSource, license: r.license, author: r.author, sourceUrl: r.sourceUrl }
        : null,
    candidates: cands,
    jobs,
  };
}

type ChapterRow = typeof chapters.$inferSelect;

function summarize(ch: ChapterRow, rows: WordRow[]): AdminChapterSummary {
  // The same rule as the children's cover (visibility.ts): the chosen word if visible, else the first visible one.
  // Only a chapter with nothing visible yet falls back to any word with a picture.
  const visible = rows.filter((r) => r.imageFile !== null && isVisible(r.word));
  const withImage = rows.filter((r) => r.imageFile !== null);
  const cover = visible.length > 0 ? (visible.find((r) => r.word.id === ch.coverWordId) ?? visible[0]) : withImage[0];
  return {
    id: ch.id,
    number: ch.number,
    title: ch.title,
    status: ch.status,
    wordCount: rows.length,
    visibleCount: rows.filter((r) => isVisible(r.word)).length,
    coverImageUrl: cover?.imageFile ? mediaUrl(cover.imageFile) : null,
  };
}

/** Every chapter, whatever its status, in the order children see them. */
export async function adminChapterList(db: Db): Promise<AdminChapterSummary[]> {
  const list = await db.select().from(chapters).orderBy(asc(chapters.sortOrder), asc(chapters.number));
  const rows = await loadWords(
    db,
    list.map((c) => c.id),
  );
  return list.map((ch) =>
    summarize(
      ch,
      rows.filter((r) => r.word.chapterId === ch.id),
    ),
  );
}

export async function adminChapterSummary(db: Db, id: number): Promise<AdminChapterSummary | null> {
  const detail = await adminChapterDetail(db, id);
  if (!detail) return null;
  const { coverWordId: _c, words: _w, ...summary } = detail;
  return summary;
}

export async function adminChapterDetail(db: Db, id: number): Promise<AdminChapterDetail | null> {
  const [ch] = await db.select().from(chapters).where(eq(chapters.id, id));
  if (!ch) return null;
  const rows = await loadWords(db, [id]);
  const ids = rows.map((r) => r.word.id);
  const cands = await loadCandidates(db, ids);
  const jobs = await jobsForWords(db, ids);
  return {
    ...summarize(ch, rows),
    coverWordId: ch.coverWordId,
    words: rows.map((r) => toAdminWord(r, cands.get(r.word.id), jobs.get(r.word.id))),
  };
}

export async function adminWord(db: Db, id: number): Promise<AdminWord | null> {
  const [w] = await db.select({ chapterId: words.chapterId }).from(words).where(eq(words.id, id));
  if (!w) return null;
  const detail = await adminChapterDetail(db, w.chapterId);
  return detail?.words.find((x) => x.id === id) ?? null;
}
