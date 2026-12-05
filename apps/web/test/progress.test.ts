import { expect, test, vi } from "vitest";
import { EXERCISE_KINDS } from "../src/engine/kinds.js";
import { chapterStars, createProgressStore, forgetSavedData } from "../src/progress.js";

test("stars live only while the page is open: a new store starts empty", () => {
  const store = createProgressStore();
  store.markDone(3, "snd-img");
  expect(store.isDone(3, "snd-img")).toBe(true);
  expect(store.isDone(3, "img-txt")).toBe(false);
  expect(createProgressStore().get()).toEqual({});
});

test("forgetSavedData removes what older versions kept on the device", () => {
  const data = new Map([
    ["ek.progress.v1", '{"1":["yes-no"]}'],
    ["ek.selection.v1", '{"chapters":[1],"kinds":[]}'],
    ["other", "x"],
  ]);
  forgetSavedData({ removeItem: (k: string) => void data.delete(k) });
  expect([...data.keys()]).toEqual(["other"]);
});

test("forgetSavedData survives storage that throws or is missing", () => {
  expect(() =>
    forgetSavedData({
      removeItem: () => {
        throw new Error("SecurityError");
      },
    }),
  ).not.toThrow();
  expect(() => forgetSavedData(null)).not.toThrow();
});

test("markDone is idempotent", () => {
  const store = createProgressStore();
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
  const store = createProgressStore();
  const fn = vi.fn();
  const off = store.subscribe(fn);
  store.markDone(1, "yes-no");
  expect(fn).toHaveBeenCalledTimes(1);
  off();
  store.markDone(1, "snd-img");
  expect(fn).toHaveBeenCalledTimes(1);
});
