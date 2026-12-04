import { expect, test } from "vitest";
import { EXERCISE_KINDS, KIND_INFO } from "../src/engine/kinds.js";
import {
  buildChoice,
  buildMatchRound,
  buildYesNo,
  pickDistractors,
  pickReserve,
  poolFor,
} from "../src/engine/questions.js";
import { bundle, chapter, word } from "./words.js";

const rng = () => 0;
const animals = [word(1, "cat"), word(2, "dog"), word(3, "fish"), word(4, "bird")];
const fruit = [word(5, "apple"), word(6, "banana"), word(7, "orange")];
const content = bundle(chapter(1, animals), chapter(2, fruit));

test("menu order is easiest first", () => {
  expect(EXERCISE_KINDS).toEqual([
    "yes-no",
    "snd-img",
    "img-txt",
    "snd-txt",
    "txt-img",
    "img-snd",
    "txt-snd",
    "match-img-txt",
    "match-img-snd",
  ]);
});

test("choice kinds colour by the stimulus form, others are warm", () => {
  expect(KIND_INFO["snd-img"]).toMatchObject({ mechanic: "choice", stimulus: "snd", answer: "img", color: "snd" });
  expect(KIND_INFO["txt-snd"]).toMatchObject({ color: "txt", prompt: "pick-sound" });
  expect(KIND_INFO["yes-no"].color).toBe("warm");
  expect(KIND_INFO["match-img-snd"]).toMatchObject({ mechanic: "match", color: "warm" });
});

test("pool splits the chapter from the other chapters", () => {
  const pool = poolFor(content, 2);
  expect(pool.chapter).toEqual(fruit);
  expect(pool.others).toEqual(animals);
});

test("takes distractors from the same chapter first", () => {
  const pool = poolFor(bundle(chapter(1, animals), chapter(2, [...fruit, word(8, "pear"), word(9, "plum")])), 1);
  const ds = pickDistractors(animals[0]!, pool, 3, rng);
  expect(ds.map((w) => w.id).sort()).toEqual([2, 3, 4]);
});

test("fills missing distractors from other chapters", () => {
  const pool = poolFor(bundle(chapter(1, animals.slice(0, 2)), chapter(2, fruit)), 1);
  const ds = pickDistractors(animals[0]!, pool, 3, rng);
  expect(ds).toHaveLength(3);
  expect(ds.filter((w) => w.id === 2)).toHaveLength(1);
  expect(ds.filter((w) => w.id >= 5)).toHaveLength(2);
});

test("never offers a distractor with the target's text or image", () => {
  const target = word(7, "orange");
  const pool = poolFor(
    bundle(
      chapter(2, [target, word(5, "apple")]),
      chapter(3, [word(20, "Orange "), word(21, "ball", target.imageUrl), word(22, "red")]),
    ),
    2,
  );
  const ds = pickDistractors(target, pool, 3, rng);
  expect(ds.map((w) => w.id).sort()).toEqual([22, 5]);
});

test("distractors are unique by text among themselves", () => {
  const pool = poolFor(bundle(chapter(1, [word(1, "cat"), word(2, "dog")]), chapter(2, [word(3, "Dog")])), 1);
  expect(pickDistractors(word(1, "cat"), pool, 3, rng).map((w) => w.id)).toEqual([2]);
});

test("offers fewer options when the bundle is small", () => {
  const two = [word(1, "cat"), word(2, "dog")];
  const q = buildChoice("snd-img", two[0]!, poolFor(bundle(chapter(1, two)), 1), 4, rng);
  expect(q.options).toHaveLength(2);
});

test("choice options contain the target exactly once", () => {
  const q = buildChoice("img-txt", animals[2]!, poolFor(content, 1), 4, Math.random);
  expect(q.options).toHaveLength(4);
  expect(q.options.filter((w) => w.id === 3)).toHaveLength(1);
  expect(q.target).toEqual(animals[2]);
  expect(q.kind).toBe("img-txt");
});

test("yes-no mismatch uses another word even with two words", () => {
  const two = [word(1, "cat"), word(2, "dog")];
  const q = buildYesNo(two[0]!, poolFor(bundle(chapter(1, two)), 1), () => 0.9);
  expect(q.matches).toBe(false);
  expect(q.shown.id).toBe(2);
});

test("yes-no match plays the target itself", () => {
  const q = buildYesNo(animals[0]!, poolFor(content, 1), () => 0.1);
  expect(q.matches).toBe(true);
  expect(q.shown).toEqual(animals[0]);
});

test("single-word match round gets fillers from passed words", () => {
  const r = buildMatchRound([animals[0]!], [animals[1]!, animals[2]!, animals[3]!], rng);
  expect(r.pairs).toEqual([animals[0]]);
  expect(r.left).toHaveLength(3);
  expect(r.right).toHaveLength(3);
});

test("match columns hold the same words", () => {
  const r = buildMatchRound(animals, [], Math.random);
  expect(r.pairs).toEqual(animals);
  expect([...r.left].map((w) => w.id).sort()).toEqual([1, 2, 3, 4]);
  expect([...r.right].map((w) => w.id).sort()).toEqual([1, 2, 3, 4]);
});

test("reserve comes from other chapters with distinct texts and images", () => {
  const r = pickReserve(content, 2, Math.random, 6);
  expect(r.map((w) => w.id).sort()).toEqual([1, 2, 3, 4]);
});

test("reserve is capped and skips words that look like the chapter's", () => {
  const b = bundle(
    chapter(1, [word(1, "cat"), word(2, "dog")]),
    chapter(2, [word(3, "Cat"), word(4, "pig", "/media/2.svg"), word(5, "cow"), word(6, "hen"), word(7, "fox")]),
  );
  const r = pickReserve(b, 1, () => 0, 2);
  expect(r).toHaveLength(2);
  expect(r.map((w) => w.id).some((id) => id === 3 || id === 4)).toBe(false);
});

test("a pool over several chapters takes their words together; the rest are others", () => {
  const b = bundle(chapter(1, [word(1, "cat")]), chapter(2, [word(2, "dog")]), chapter(3, [word(3, "red")]));
  const pool = poolFor(b, [1, 3]);
  expect(pool.chapter.map((w) => w.id)).toEqual([1, 3]);
  expect(pool.others.map((w) => w.id)).toEqual([2]);
});

test("reserve for several chapters skips all their words", () => {
  const b = bundle(
    chapter(1, [word(1, "cat")]),
    chapter(2, [word(2, "dog")]),
    chapter(3, [word(3, "red"), word(4, "Cat")]),
  );
  expect(pickReserve(b, [1, 2], () => 0, 6).map((w) => w.id)).toEqual([3]);
});
