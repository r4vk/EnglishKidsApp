// Pure rules for the admin panel; the routes and the tests share them.

export type DerivedStatus = "pending" | "needs_review" | "approved";

/**
 * A word's status follows from what it has: no picture or recording → pending; both → needs review
 * until the admin approves. Any change to the picture, recording or text takes the approval away.
 */
export function wordStatus(w: { hasImage: boolean; hasAudio: boolean; approved: boolean }): DerivedStatus {
  if (!w.hasImage || !w.hasAudio) return "pending";
  return w.approved ? "approved" : "needs_review";
}

type WordLike = { status: string; imageAssetId: number | null; audioAssetId: number | null };

/** Children see a word only when it is approved and has both a picture and a recording (as in visibility.ts). */
export function isVisible(w: WordLike): boolean {
  return w.status === "approved" && w.imageAssetId !== null && w.audioAssetId !== null;
}

export const MIN_VISIBLE_WORDS = 2;

export function canPublish(words: readonly WordLike[]): boolean {
  return words.filter(isVisible).length >= MIN_VISIBLE_WORDS;
}
