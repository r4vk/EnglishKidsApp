// Pure rules for the admin panel; the routes and the tests share them.
import type { AdminWord, JobType } from "@ek/shared";

export type DerivedStatus = "pending" | "needs_review" | "approved";

/**
 * A word's status follows from what it has: no picture or recording → pending; both → needs review
 * until the admin approves. Any change to the picture, recording or text takes the approval away.
 */
export function wordStatus(w: { hasImage: boolean; hasAudio: boolean; approved: boolean }): DerivedStatus {
  if (!w.hasImage || !w.hasAudio) return "pending";
  return w.approved ? "approved" : "needs_review";
}

/**
 * The status with the AI pipeline in mind. An approved word stays approved while a job runs (jobs never
 * change its files); otherwise an active job means processing, and a failed job counts only while the
 * word still lacks what that job was meant to make.
 */
export function pipelineStatus(w: {
  hasImage: boolean;
  hasAudio: boolean;
  approved: boolean;
  active: boolean;
  failed: readonly JobType[];
}): AdminWord["status"] {
  if (w.approved && w.hasImage && w.hasAudio) return "approved";
  if (w.active) return "processing";
  const imageFailed = w.failed.some((t) => t === "find_images" || t === "generate_image");
  if ((imageFailed && !w.hasImage) || (w.failed.includes("generate_audio") && !w.hasAudio)) return "failed";
  return wordStatus(w);
}

type WordLike = { status: string; text: string | null; imageAssetId: number | null; audioAssetId: number | null };

/**
 * Children see a word only when it is approved, has its English text and both a picture and a recording
 * (as in visibility.ts).
 */
export function isVisible(w: WordLike): boolean {
  return w.status === "approved" && w.text !== null && w.imageAssetId !== null && w.audioAssetId !== null;
}

export const MIN_VISIBLE_WORDS = 2;

export function canPublish(words: readonly WordLike[]): boolean {
  return words.filter(isVisible).length >= MIN_VISIBLE_WORDS;
}
