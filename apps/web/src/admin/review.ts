import type { AdminWord } from "@ek/shared";

/**
 * The words waiting for the admin's look, in the order they will be shown. Words already in the queue keep their
 * place, so a refresh never swaps the word on screen; words that became ready since go last, skipped words go last,
 * and words that are no longer waiting (approved, sent back to the AI, deleted) leave — except the word on screen,
 * which stays until it is approved, deleted or skipped.
 */
export function nextQueue(queue: number[], words: AdminWord[], skipped: number[]): number[] {
  const ready = words.filter((w) => w.status === "needs_review" && w.text !== null).map((w) => w.id);
  const waiting = new Set(ready);
  // The word on screen stays while the admin fixes it (a new AI job makes it "processing" for a while).
  const onScreen = words.find((w) => w.id === queue[0] && w.status !== "approved" && w.text !== null);
  const kept = queue.filter(
    (id, i) => (waiting.has(id) || (i === 0 && onScreen !== undefined)) && !skipped.includes(id),
  );
  const fresh = ready.filter((id) => !queue.includes(id) && !skipped.includes(id));
  return [...kept, ...fresh, ...skipped.filter((id) => waiting.has(id))];
}
