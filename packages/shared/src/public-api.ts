import { z } from "zod";

/** A word with all three forms: written text, picture and pronunciation. */
export const PublicWord = z.object({
  id: z.number().int(),
  text: z.string(),
  imageUrl: z.string(),
  audioUrl: z.string(),
});
export type PublicWord = z.infer<typeof PublicWord>;

/** A chapter as children see it: published and with at least 2 visible words. */
export const BundleChapter = z.object({
  id: z.number().int(),
  number: z.number().int(),
  title: z.string(),
  coverImageUrl: z.string().nullable(),
  words: z.array(PublicWord),
});
export type BundleChapter = z.infer<typeof BundleChapter>;

/**
 * All visible content in one response. The browser caches it and revalidates with ETag;
 * distractors for exercises come from other chapters of the same bundle.
 */
export const ContentBundle = z.object({
  version: z.string(),
  chapters: z.array(BundleChapter),
});
export type ContentBundle = z.infer<typeof ContentBundle>;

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
