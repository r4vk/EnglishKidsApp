import type { ContentBundle, PublicWord } from "@ek/shared/public";
import type { ExerciseKind } from "./kinds.js";
import { type Rng, shuffle } from "./random.js";

/** Words of the current chapter, and of every other chapter as a reserve of distractors. */
export type WordPool = { chapter: readonly PublicWord[]; others: readonly PublicWord[] };

/** One chapter, or the chapters of a mixed session. */
type Chapters = number | readonly number[];
const idsOf = (c: Chapters): readonly number[] => (typeof c === "number" ? [c] : c);

export function poolFor(bundle: ContentBundle, chapters: Chapters): WordPool {
  const ids = idsOf(chapters);
  return {
    chapter: bundle.chapters.filter((c) => ids.includes(c.id)).flatMap((c) => c.words),
    others: bundle.chapters.filter((c) => !ids.includes(c.id)).flatMap((c) => c.words),
  };
}

const norm = (text: string) => text.trim().toLowerCase();

/**
 * A fixed handful of words from other chapters, chosen when a chapter is opened. Distractors that a small chapter
 * lacks come only from here, so they can be fetched ahead with the chapter (spec 6.5: no requests mid-exercise).
 */
export function pickReserve(bundle: ContentBundle, chapters: Chapters, rng: Rng, size = 6): PublicWord[] {
  const own = poolFor(bundle, chapters).chapter;
  const texts = new Set(own.map((w) => norm(w.text)));
  const images = new Set(own.map((w) => w.imageUrl));
  const picked: PublicWord[] = [];
  for (const w of shuffle(poolFor(bundle, chapters).others, rng)) {
    if (picked.length >= size) break;
    if (texts.has(norm(w.text)) || images.has(w.imageUrl)) continue;
    texts.add(norm(w.text));
    images.add(w.imageUrl);
    picked.push(w);
  }
  return picked;
}

/**
 * Wrong answers: same chapter first, then other chapters. Never a word that looks or reads like the target
 * (same text or same picture) or like another distractor, so there is always exactly one right answer.
 */
export function pickDistractors(target: PublicWord, pool: WordPool, count: number, rng: Rng): PublicWord[] {
  const texts = new Set([norm(target.text)]);
  const images = new Set([target.imageUrl]);
  const picked: PublicWord[] = [];
  for (const w of [...shuffle(pool.chapter, rng), ...shuffle(pool.others, rng)]) {
    if (picked.length >= count) break;
    if (texts.has(norm(w.text)) || images.has(w.imageUrl)) continue;
    texts.add(norm(w.text));
    images.add(w.imageUrl);
    picked.push(w);
  }
  return picked;
}

export type ChoiceQuestion = { kind: ExerciseKind; target: PublicWord; options: PublicWord[] };

export function buildChoice(
  kind: ExerciseKind,
  target: PublicWord,
  pool: WordPool,
  optionCount: number,
  rng: Rng,
): ChoiceQuestion {
  return { kind, target, options: shuffle([target, ...pickDistractors(target, pool, optionCount - 1, rng)], rng) };
}

/** The picture of `target` with the pronunciation of `shown`; half of the pairs are deliberately wrong. */
export type YesNoQuestion = { target: PublicWord; shown: PublicWord; matches: boolean };

export function buildYesNo(target: PublicWord, pool: WordPool, rng: Rng): YesNoQuestion {
  const [other] = rng() < 0.5 ? [] : pickDistractors(target, pool, 1, rng);
  return other ? { target, shown: other, matches: false } : { target, shown: target, matches: true };
}

export type MatchRound = { pairs: PublicWord[]; left: PublicWord[]; right: PublicWord[] };

/** A one-word round would be trivial, so it is padded with up to two already passed words (not scored). */
export function buildMatchRound(
  roundWords: readonly PublicWord[],
  passedWords: readonly PublicWord[],
  rng: Rng,
): MatchRound {
  const fillers = roundWords.length === 1 ? shuffle(passedWords, rng).slice(0, 2) : [];
  const all = [...roundWords, ...fillers];
  return { pairs: [...roundWords], left: shuffle(all, rng), right: shuffle(all, rng) };
}
