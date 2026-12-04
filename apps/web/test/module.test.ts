import { expect, test } from "vitest";
import { completeRound, createModule, isDone, markWrong, nextRound } from "../src/engine/module.js";
import { shuffle } from "../src/engine/random.js";

const rng = () => 0;

test("creates a queue with every word once", () => {
  const s = createModule([1, 2, 3], rng);
  expect([...s.queue].sort()).toEqual([1, 2, 3]);
  expect(s.total).toBe(3);
  expect(s.passed).toEqual([]);
});

test("passes a word answered without a mistake", () => {
  const m = createModule([1, 2], rng);
  const first = m.queue[0]!;
  const s = completeRound(m, [first]);
  expect(s.passed).toEqual([first]);
  expect(s.queue).not.toContain(first);
});

test("requeues a word answered after a mistake at the end", () => {
  let s = createModule([1, 2, 3], rng);
  const id = nextRound(s, 1)[0]!;
  s = completeRound(markWrong(s, id), [id]);
  expect(s.queue.at(-1)).toBe(id);
  expect(s.queue).toHaveLength(3);
  expect(s.passed).not.toContain(id);
  expect(s.flagged).toEqual([]);
});

test("markWrong is idempotent", () => {
  const s = createModule([1, 2], rng);
  const id = s.queue[0]!;
  expect(markWrong(markWrong(s, id), id).flagged).toEqual([id]);
});

test("finishes only when every word is passed without a mistake", () => {
  let s = createModule([1, 2], rng);
  const a = nextRound(s, 1)[0]!;
  s = completeRound(markWrong(s, a), [a]);
  const b = nextRound(s, 1)[0]!;
  expect(b).not.toBe(a);
  s = completeRound(s, [b]);
  expect(isDone(s)).toBe(false);
  expect(nextRound(s, 1)).toEqual([a]);
  s = completeRound(s, [a]);
  expect(isDone(s)).toBe(true);
  expect([...s.passed].sort()).toEqual([1, 2]);
});

test("completeRound ignores filler ids outside the queue", () => {
  const m = createModule([1, 2], rng);
  const id = m.queue[0]!;
  const s = completeRound(m, [id, 999]);
  expect(s.passed).toEqual([id]);
  expect(s.queue).not.toContain(999);
});

test("a round of several words requeues only the flagged ones", () => {
  let s = createModule([1, 2, 3, 4, 5], rng);
  const round = nextRound(s, 4);
  s = completeRound(markWrong(s, round[1]!), round);
  expect(s.queue).toHaveLength(2);
  expect(s.queue.at(-1)).toBe(round[1]);
  expect(s.passed).toHaveLength(3);
});

test("nextRound never returns more than the queue holds", () => {
  expect(nextRound(createModule([1], rng), 4)).toHaveLength(1);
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
