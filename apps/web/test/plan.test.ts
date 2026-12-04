import { expect, test } from "vitest";
import type { ExerciseKind } from "../src/engine/kinds.js";
import { afterRound, planSession, type Round } from "../src/engine/plan.js";
import { shuffle } from "../src/engine/random.js";
import { BLOCK_WORDS } from "../src/engine/selection.js";

const rng = () => 0;
const one = () => 1;
const kindsOf = (plan: Round[]) => plan.map((r) => r.kind);
const wordsOf = (plan: Round[]) => plan.flatMap((r) => r.ids);

test("one kind asks every word once, in rounds of the kind's size", () => {
  const plan = planSession([1, 2, 3, 4, 5], ["match-img-txt"], () => 4, rng);
  expect(plan.map((r) => r.ids.length)).toEqual([4, 1]);
  expect([...wordsOf(plan)].sort()).toEqual([1, 2, 3, 4, 5]);
});

test("several kinds switch after a block of BLOCK_WORDS words", () => {
  const plan = planSession([1, 2, 3, 4, 5, 6, 7, 8], ["snd-img", "img-txt"], one, rng);
  expect(kindsOf(plan)).toEqual([...Array(BLOCK_WORDS).fill("snd-img"), ...Array(BLOCK_WORDS).fill("img-txt")]);
});

test("a small chapter goes round again so every chosen kind gets its block", () => {
  // The owner's chapters have 2-3 words: before, the session ended after the first kind.
  const kinds: ExerciseKind[] = ["snd-img", "img-txt", "yes-no"];
  const plan = planSession([1, 2], kinds, one, rng);
  expect(new Set(kindsOf(plan))).toEqual(new Set(kinds));
  expect(kindsOf(plan)).toEqual(["snd-img", "snd-img", "img-txt", "img-txt", "yes-no", "yes-no"]);
});

test("words run out mid-way: only the kinds still missing get the extra words", () => {
  // 6 words, 3 kinds: 4 + 2 cover two kinds, then one block of the third.
  const plan = planSession([1, 2, 3, 4, 5, 6], ["snd-img", "img-txt", "txt-img"], one, rng);
  const kinds = kindsOf(plan);
  expect(kinds.filter((k) => k === "snd-img")).toHaveLength(4);
  expect(kinds.filter((k) => k === "img-txt")).toHaveLength(2);
  expect(kinds.filter((k) => k === "txt-img")).toHaveLength(BLOCK_WORDS);
  expect(plan).toHaveLength(10);
});

test("many words and two kinds: kinds keep alternating until every word was asked once", () => {
  const ids = Array.from({ length: 10 }, (_, i) => i + 1);
  const plan = planSession(ids, ["snd-img", "img-txt"], one, rng);
  expect(wordsOf(plan)).toHaveLength(10);
  expect(kindsOf(plan).slice(8)).toEqual(["snd-img", "snd-img"]);
});

test("a round never holds the same word twice", () => {
  const plan = planSession([1, 2, 3], ["match-img-txt", "match-img-snd"], () => 4, rng);
  for (const r of plan) expect(new Set(r.ids).size).toBe(r.ids.length);
  expect(new Set(kindsOf(plan))).toEqual(new Set(["match-img-txt", "match-img-snd"]));
});

test("no words, no rounds", () => {
  expect(planSession([], ["snd-img"], one, rng)).toEqual([]);
});

test("afterRound keeps the plan when the round showed every word", () => {
  const plan: Round[] = [
    { kind: "match-img-txt", ids: [1, 2, 3, 4] },
    { kind: "snd-img", ids: [5] },
  ];
  expect(afterRound(plan, 0, [1, 2, 3, 4])).toBe(plan);
});

test("afterRound asks the words a narrowed round did not show right after it, in the same kind", () => {
  const plan: Round[] = [
    { kind: "match-img-txt", ids: [1, 2, 3, 4] },
    { kind: "snd-img", ids: [5] },
  ];
  expect(afterRound(plan, 0, [1, 2, 3, 999])).toEqual([
    { kind: "match-img-txt", ids: [1, 2, 3, 4] },
    { kind: "match-img-txt", ids: [4] },
    { kind: "snd-img", ids: [5] },
  ]);
});

test("shuffle keeps all items and does not mutate input", () => {
  const input = [1, 2, 3, 4];
  const out = shuffle(input, Math.random);
  expect(input).toEqual([1, 2, 3, 4]);
  expect([...out].sort()).toEqual([1, 2, 3, 4]);
});

test("shuffle is deterministic for a given rng", () => {
  expect(shuffle([1, 2, 3], () => 0)).toEqual(shuffle([1, 2, 3], () => 0));
});
