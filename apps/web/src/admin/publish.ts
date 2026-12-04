/** As on the server (rules.ts): a chapter needs 2 approved words with picture and recording. */
export const MIN_VISIBLE_WORDS = 2;

/** Why a chapter cannot be published yet, as plain text (no hover on an iPad); null when it can. */
export function publishBlocker(visibleCount: number): string | null {
  const missing = MIN_VISIBLE_WORDS - visibleCount;
  if (missing <= 0) return null;
  const words = missing === 1 ? "1 zatwierdzonego słówka" : `${missing} zatwierdzonych słówek`;
  const have = visibleCount === 1 ? "jest 1" : `są ${visibleCount}`;
  return `Brakuje jeszcze ${words} (${have} z ${MIN_VISIBLE_WORDS}).`;
}
