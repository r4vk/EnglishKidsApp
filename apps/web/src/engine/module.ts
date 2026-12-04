import { type Rng, shuffle } from "./random.js";

/**
 * One run of an exercise over a chapter (spec 6.2): every word must be answered once without a mistake.
 * A word answered after a mistake goes back to the end of the queue — no restart of the module.
 */
export type ModuleState = {
  readonly queue: readonly number[];
  readonly passed: readonly number[];
  readonly flagged: readonly number[];
  readonly total: number;
};

export function createModule(wordIds: readonly number[], rng: Rng): ModuleState {
  return { queue: shuffle(wordIds, rng), passed: [], flagged: [], total: wordIds.length };
}

export function nextRound(state: ModuleState, size: number): number[] {
  return state.queue.slice(0, Math.max(0, size));
}

export function markWrong(state: ModuleState, wordId: number): ModuleState {
  if (state.flagged.includes(wordId)) return state;
  return { ...state, flagged: [...state.flagged, wordId] };
}

/** Closes a round: flagged words return to the end of the queue, the rest are passed. Fillers are ignored. */
export function completeRound(state: ModuleState, roundIds: readonly number[]): ModuleState {
  const inRound = roundIds.filter((id) => state.queue.includes(id));
  const rest = state.queue.filter((id) => !inRound.includes(id));
  const again = inRound.filter((id) => state.flagged.includes(id));
  const passed = inRound.filter((id) => !state.flagged.includes(id));
  return {
    ...state,
    queue: [...rest, ...again],
    passed: [...state.passed, ...passed],
    flagged: state.flagged.filter((id) => !inRound.includes(id)),
  };
}

export function isDone(state: ModuleState): boolean {
  return state.queue.length === 0;
}
