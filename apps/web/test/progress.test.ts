import { expect, test, vi } from "vitest";
import { EXERCISE_KINDS } from "../src/engine/kinds.js";
import { chapterStars, createProgressStore } from "../src/progress.js";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

test("marks an exercise done and persists it under ek.progress.v1", () => {
  const storage = fakeStorage();
  const store = createProgressStore(storage);
  store.markDone(3, "snd-img");
  expect(store.isDone(3, "snd-img")).toBe(true);
  expect(store.isDone(3, "img-txt")).toBe(false);
  expect(JSON.parse(storage.data.get("ek.progress.v1")!)).toEqual({ "3": ["snd-img"] });
});

test("loads saved progress on creation", () => {
  const store = createProgressStore(fakeStorage({ "ek.progress.v1": '{"1":["yes-no"]}' }));
  expect(store.isDone(1, "yes-no")).toBe(true);
});

test("ignores corrupted progress", () => {
  expect(createProgressStore(fakeStorage({ "ek.progress.v1": "{oops" })).get()).toEqual({});
  expect(createProgressStore(fakeStorage({ "ek.progress.v1": '{"1":"x"}' })).get()).toEqual({});
});

test("falls back to memory when storage throws", () => {
  const store = createProgressStore({
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  });
  store.markDone(1, "snd-img");
  expect(store.isDone(1, "snd-img")).toBe(true);
});

test("works without any storage", () => {
  const store = createProgressStore(null);
  store.markDone(1, "yes-no");
  expect(store.isDone(1, "yes-no")).toBe(true);
});

test("markDone is idempotent", () => {
  const store = createProgressStore(null);
  store.markDone(1, "yes-no");
  store.markDone(1, "yes-no");
  expect(store.get()).toEqual({ "1": ["yes-no"] });
});

test("stars: 0 for none, 1 for one, 5 for all nine", () => {
  expect(chapterStars({}, 1)).toBe(0);
  expect(chapterStars({ "1": ["yes-no"] }, 1)).toBe(1);
  expect(chapterStars({ "1": EXERCISE_KINDS.slice(0, 4) }, 1)).toBe(2);
  expect(chapterStars({ "1": [...EXERCISE_KINDS] }, 1)).toBe(5);
  expect(chapterStars({ "1": [...EXERCISE_KINDS] }, 2)).toBe(0);
});

test("stars ignore unknown kinds", () => {
  expect(chapterStars({ "1": ["old-kind" as never] }, 1)).toBe(0);
});

test("notifies subscribers on change", () => {
  const store = createProgressStore(null);
  const fn = vi.fn();
  const off = store.subscribe(fn);
  store.markDone(1, "yes-no");
  expect(fn).toHaveBeenCalledTimes(1);
  off();
  store.markDone(1, "snd-img");
  expect(fn).toHaveBeenCalledTimes(1);
});
