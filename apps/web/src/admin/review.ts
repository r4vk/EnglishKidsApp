import type { AdminWord } from "@ek/shared";

/**
 * The words waiting for the admin's look, in the order they will be shown. Words already in the queue keep their
 * place, so a refresh never swaps the word on screen; words that became ready since go last, skipped words go last,
 * and words that are no longer waiting (approved, sent back to the AI, deleted) leave.
 */
export function nextQueue(queue: number[], words: AdminWord[], skipped: number[]): number[] {
  const ready = words.filter((w) => w.status === "needs_review" && w.text !== null).map((w) => w.id);
  const waiting = new Set(ready);
  const kept = queue.filter((id) => waiting.has(id) && !skipped.includes(id));
  const fresh = ready.filter((id) => !queue.includes(id) && !skipped.includes(id));
  return [...kept, ...fresh, ...skipped.filter((id) => waiting.has(id))];
}
