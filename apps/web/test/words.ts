import type { BundleChapter, ContentBundle, PublicWord } from "@ek/shared";

export const word = (id: number, text: string, imageUrl = `/media/${id}.svg`): PublicWord => ({
  id,
  text,
  imageUrl,
  audioUrl: `/media/${id}.mp3`,
});

export const chapter = (id: number, words: PublicWord[]): BundleChapter => ({
  id,
  number: id,
  title: `Chapter ${id}`,
  coverImageUrl: words[0]?.imageUrl ?? null,
  words,
});

export const bundle = (...chapters: BundleChapter[]): ContentBundle => ({ version: "test", chapters });
