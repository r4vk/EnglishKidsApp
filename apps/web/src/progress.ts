import { EXERCISE_KINDS, type ExerciseKind } from "./engine/kinds.js";

/** Finished exercises per chapter: `{ "<chapterId>": ["snd-img", ...] }`. Lives only on this device (spec 6.6). */
export type Progress = Record<string, ExerciseKind[]>;

export type ProgressStore = {
  get(): Progress;
  isDone(chapterId: number, kind: ExerciseKind): boolean;
  markDone(chapterId: number, kind: ExerciseKind): void;
  subscribe(fn: () => void): () => void;
};

type KeyValue = Pick<Storage, "getItem" | "setItem">;

const KEY = "ek.progress.v1";

function parse(raw: string | null): Progress {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
    const out: Progress = {};
    for (const [k, v] of Object.entries(data)) {
      if (Array.isArray(v)) out[k] = v.filter((x): x is ExerciseKind => typeof x === "string");
    }
    return out;
  } catch {
    return {};
  }
}

/** Storage that throws (Safari private mode, quota) or holds garbage degrades to in-memory progress. */
export function createProgressStore(storage: KeyValue | null): ProgressStore {
  let progress: Progress = {};
  try {
    progress = parse(storage?.getItem(KEY) ?? null);
  } catch {
    progress = {};
  }
  const listeners = new Set<() => void>();

  return {
    get: () => progress,
    isDone: (chapterId, kind) => progress[String(chapterId)]?.includes(kind) ?? false,
    markDone(chapterId, kind) {
      const key = String(chapterId);
      const done = progress[key] ?? [];
      if (done.includes(kind)) return;
      progress = { ...progress, [key]: [...done, kind] };
      try {
        storage?.setItem(KEY, JSON.stringify(progress));
      } catch {
        // keep the in-memory copy for this session
      }
      for (const fn of listeners) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export function browserProgressStore(): ProgressStore {
  try {
    return createProgressStore(window.localStorage);
  } catch {
    return createProgressStore(null);
  }
}

/** 0–5 stars for the chapter tile: none → 0, any → at least 1, all exercises → 5. */
export function chapterStars(progress: Progress, chapterId: number): number {
  const done = (progress[String(chapterId)] ?? []).filter((k) => EXERCISE_KINDS.includes(k)).length;
  return done === 0 ? 0 : Math.max(1, Math.floor((done * 5) / EXERCISE_KINDS.length));
}
