import { EXERCISE_KINDS, type ExerciseKind } from "./engine/kinds.js";

/** Finished exercises per chapter: `{ "<chapterId>": ["snd-img", ...] }`. Kept only in the open page (spec 6.6). */
export type Progress = Record<string, ExerciseKind[]>;

export type ProgressStore = {
  get(): Progress;
  isDone(chapterId: number, kind: ExerciseKind): boolean;
  markDone(chapterId: number, kind: ExerciseKind): void;
  subscribe(fn: () => void): () => void;
};

/**
 * Stars live only while the page is open (owner's decision, v0.2.4): there are no accounts yet, so closing the
 * site starts afresh for the next child.
 */
export function createProgressStore(): ProgressStore {
  let progress: Progress = {};
  const listeners = new Set<() => void>();

  return {
    get: () => progress,
    isDone: (chapterId, kind) => progress[String(chapterId)]?.includes(kind) ?? false,
    markDone(chapterId, kind) {
      const key = String(chapterId);
      const done = progress[key] ?? [];
      if (done.includes(kind)) return;
      progress = { ...progress, [key]: [...done, kind] };
      for (const fn of listeners) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** Keys where versions up to v0.2.3 kept stars and the last choice on the device. */
const OLD_KEYS = ["ek.progress.v1", "ek.selection.v1"];

/** Removes what older versions saved on the device, so nothing from before shows up again. */
export function forgetSavedData(storage: Pick<Storage, "removeItem"> | null): void {
  for (const key of OLD_KEYS) {
    try {
      storage?.removeItem(key);
    } catch {
      // storage blocked: there is nothing it could show either
    }
  }
}

/** 0–5 stars for the chapter tile: none → 0, any → at least 1, all exercises → 5. */
export function chapterStars(progress: Progress, chapterId: number): number {
  const done = (progress[String(chapterId)] ?? []).filter((k) => EXERCISE_KINDS.includes(k)).length;
  return done === 0 ? 0 : Math.max(1, Math.floor((done * 5) / EXERCISE_KINDS.length));
}
