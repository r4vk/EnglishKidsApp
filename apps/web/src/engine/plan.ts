import type { ExerciseKind } from "./kinds.js";
import { type Rng, shuffle } from "./random.js";
import { BLOCK_WORDS } from "./selection.js";

/** One screen of a session: the kind and the words it asks (one word, or several for matching). */
export type Round = { readonly kind: ExerciseKind; readonly ids: readonly number[] };

/**
 * Plans a whole session up front (spec 6.2). Every word is asked once in random order; a mistake is shown, the
 * child tries again, and the word counts once it is right. With several kinds, the kind changes after a block of
 * about BLOCK_WORDS words. When the words run out before every chosen kind has had its block (small chapters),
 * the words go round again, only for the kinds still missing.
 */
export function planSession(
  wordIds: readonly number[],
  kinds: readonly ExerciseKind[],
  sizeOf: (kind: ExerciseKind) => number,
  rng: Rng,
): Round[] {
  const rounds: Round[] = [];
  if (wordIds.length === 0 || kinds.length === 0) return rounds;
  const many = kinds.length > 1;
  let deck = shuffle(wordIds, rng);
  let block = 0;
  let asked = 0;
  for (;;) {
    if (deck.length === 0) {
      // kinds[0..block] have had a block; stop once that is all of them.
      if (block + 1 >= kinds.length) return rounds;
      block++;
      asked = 0;
      deck = shuffle(wordIds, rng).slice(0, (kinds.length - block) * BLOCK_WORDS);
    }
    const kind = kinds[block % kinds.length] as ExerciseKind;
    const ids = deck.slice(0, Math.max(1, sizeOf(kind)));
    deck = deck.slice(ids.length);
    rounds.push({ kind, ids });
    asked += ids.length;
    if (many && asked >= BLOCK_WORDS && deck.length > 0) {
      block++;
      asked = 0;
    }
  }
}

/**
 * After round `index`: words it planned but did not show (a matching board that shrank when the screen turned)
 * are asked right after it, in the same kind. Ids it showed that it did not plan (fillers) are ignored.
 */
export function afterRound(plan: readonly Round[], index: number, shownIds: readonly number[]): readonly Round[] {
  const round = plan[index];
  if (!round) return plan;
  const unseen = round.ids.filter((id) => !shownIds.includes(id));
  if (unseen.length === 0) return plan;
  return [...plan.slice(0, index + 1), { kind: round.kind, ids: unseen }, ...plan.slice(index + 1)];
}
