import type { PublicWord } from "@ek/shared/public";
import type { ExerciseKind } from "../engine/kinds.js";
import type { WordPool } from "../engine/questions.js";
import type { Rng } from "../engine/random.js";

/**
 * Contract of every exercise component (spec 6.3): it gets the words of one round and reports results;
 * the queue and the 100% rule live in ModuleRunner. A component is remounted for each round.
 */
export type ExerciseProps = {
  kind: ExerciseKind;
  round: PublicWord[];
  pool: WordPool;
  /** Already passed words, used as fillers for one-word matching rounds. */
  passed: PublicWord[];
  /** False while the Polish instruction is still playing; the word's sound starts after it. */
  introDone: boolean;
  onCorrect: (wordId: number) => void;
  onWrong: (wordId: number) => void;
  /** Reports the ids the round actually showed, so a layout change mid-round cannot score unseen words. */
  onRoundDone: (shownIds: number[]) => void;
  rng: Rng;
};

/** How long the "right!" state stays before the next question. */
export const ANSWER_PAUSE_MS = 700;
