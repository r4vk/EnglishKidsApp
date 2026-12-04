import type { ContentBundle, PublicWord } from "@ek/shared/public";
import type { Progress } from "../progress.js";
import { EXERCISE_KINDS, type ExerciseKind } from "./kinds.js";

/** How many chapters a child may practise at once. */
export const MAX_CHAPTERS = 3;
/** About this many words of one kind before the session switches to the next chosen kind. */
export const BLOCK_WORDS = 4;

/** Chapters in the order tapped; `null` when a fourth would be added (the sticker shakes instead). */
export function toggleChapter(selected: readonly number[], id: number): number[] | null {
  if (selected.includes(id)) return selected.filter((x) => x !== id);
  if (selected.length >= MAX_CHAPTERS) return null;
  return [...selected, id];
}

/** Kinds, always in menu order (easiest first), so a mixed session warms up before matching. */
export function toggleKind(selected: readonly ExerciseKind[], kind: ExerciseKind): ExerciseKind[] {
  const next = selected.includes(kind) ? selected.filter((k) => k !== kind) : [...selected, kind];
  return EXERCISE_KINDS.filter((k) => next.includes(k));
}

const norm = (text: string) => text.trim().toLowerCase();

/** The words of the chosen chapters, in their order; a word with the same text counts once. */
export function sessionWords(bundle: ContentBundle, chapterIds: readonly number[]): PublicWord[] {
  const seen = new Set<string>();
  const out: PublicWord[] = [];
  for (const id of chapterIds) {
    for (const w of bundle.chapters.find((c) => c.id === id)?.words ?? []) {
      if (seen.has(norm(w.text))) continue;
      seen.add(norm(w.text));
      out.push(w);
    }
  }
  return out;
}

/** Kinds already finished in every one of the chosen chapters (their star shows on the exercise menu). */
export function kindsDone(progress: Progress, chapterIds: readonly number[]): ExerciseKind[] {
  if (chapterIds.length === 0) return [];
  return EXERCISE_KINDS.filter((k) => chapterIds.every((id) => progress[String(id)]?.includes(k)));
}

export type Selection = { chapters: number[]; kinds: ExerciseKind[] };
export type SelectionStore = { get(): Selection; set(selection: Selection): void };

type KeyValue = Pick<Storage, "getItem" | "setItem">;
const KEY = "ek.selection.v1";

function parse(raw: string | null): Selection {
  const empty: Selection = { chapters: [], kinds: [] };
  if (!raw) return empty;
  try {
    const data = JSON.parse(raw) as { chapters?: unknown; kinds?: unknown };
    if (!Array.isArray(data.chapters) || !Array.isArray(data.kinds)) return empty;
    return {
      chapters: data.chapters.filter((x): x is number => Number.isInteger(x)).slice(0, MAX_CHAPTERS),
      kinds: EXERCISE_KINDS.filter((k) => (data.kinds as unknown[]).includes(k)),
    };
  } catch {
    return empty;
  }
}

/** The last choice on this device, offered again next time. Broken or missing storage means no memory. */
export function createSelectionStore(storage: KeyValue | null): SelectionStore {
  let current: Selection;
  try {
    current = parse(storage?.getItem(KEY) ?? null);
  } catch {
    current = parse(null);
  }
  return {
    get: () => current,
    set(selection) {
      current = selection;
      try {
        storage?.setItem(KEY, JSON.stringify(selection));
      } catch {
        // remembered for this visit only
      }
    },
  };
}

export function browserSelectionStore(): SelectionStore {
  try {
    return createSelectionStore(window.localStorage);
  } catch {
    return createSelectionStore(null);
  }
}
