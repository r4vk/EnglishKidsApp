import { z } from "zod";

/** Chapter as seen by children: only published chapters with at least 2 visible words. */
export const PublicChapter = z.object({
  id: z.number().int(),
  number: z.number().int(),
  title: z.string(),
  coverImageUrl: z.string().nullable(),
  wordCount: z.number().int(),
});
export type PublicChapter = z.infer<typeof PublicChapter>;

/** A word with all three forms: written text, picture and pronunciation. */
export const PublicWord = z.object({
  id: z.number().int(),
  text: z.string(),
  imageUrl: z.string(),
  audioUrl: z.string(),
});
export type PublicWord = z.infer<typeof PublicWord>;

/** `extras` are words from other chapters, used as distractors when a chapter is small. */
export const ChapterWordsResponse = z.object({
  words: z.array(PublicWord),
  extras: z.array(PublicWord).default([]),
});
export type ChapterWordsResponse = z.infer<typeof ChapterWordsResponse>;

export const Credit = z.object({
  imageUrl: z.string(),
  author: z.string().nullable(),
  license: z.string(),
  sourceUrl: z.string().nullable(),
  attributionText: z.string().nullable(),
});
export type Credit = z.infer<typeof Credit>;

export const Health = z.object({
  env: z.enum(["dev", "prod"]),
  version: z.string(),
  build_sha: z.string(),
  db: z.enum(["ok", "error"]),
});
export type Health = z.infer<typeof Health>;
