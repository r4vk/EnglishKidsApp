import { expect, test } from "vitest";
import {
  createSelectionStore,
  kindsDone,
  MAX_CHAPTERS,
  sessionWords,
  toggleChapter,
  toggleKind,
} from "../src/engine/selection.js";
import { bundle, chapter, word } from "./words.js";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

test("toggleChapter adds and removes, in tap order", () => {
  expect(toggleChapter([], 4)).toEqual([4]);
  expect(toggleChapter([4], 2)).toEqual([4, 2]);
  expect(toggleChapter([4, 2], 4)).toEqual([2]);
});

test("toggleChapter refuses a fourth chapter", () => {
  expect(MAX_CHAPTERS).toBe(3);
  expect(toggleChapter([1, 2, 3], 4)).toBeNull();
  expect(toggleChapter([1, 2, 3], 2)).toEqual([1, 3]);
});

test("toggleKind keeps the menu order, any number of kinds", () => {
  expect(toggleKind([], "match-img-txt")).toEqual(["match-img-txt"]);
  expect(toggleKind(["match-img-txt"], "yes-no")).toEqual(["yes-no", "match-img-txt"]);
  expect(toggleKind(["yes-no", "match-img-txt"], "yes-no")).toEqual(["match-img-txt"]);
});

test("sessionWords joins the chapters and counts the same word once", () => {
  const b = bundle(
    chapter(1, [word(1, "cat"), word(2, "dog")]),
    chapter(2, [word(3, "Cat"), word(4, "pig")]),
    chapter(3, [word(5, "red")]),
  );
  expect(sessionWords(b, [2, 1]).map((w) => w.id)).toEqual([3, 4, 2]);
  expect(sessionWords(b, [9])).toEqual([]);
});

test("kindsDone: a kind counts when every chosen chapter has it done", () => {
  const progress = { "1": ["yes-no", "snd-img"], "2": ["yes-no"] } as const;
  expect(kindsDone({ ...progress, "1": [...progress["1"]], "2": [...progress["2"]] }, [1, 2])).toEqual(["yes-no"]);
  expect(kindsDone({}, [])).toEqual([]);
});

test("the selection is saved under ek.selection.v1 and read back", () => {
  const storage = fakeStorage();
  createSelectionStore(storage).set({ chapters: [2, 5], kinds: ["snd-img"] });
  expect(JSON.parse(storage.data.get("ek.selection.v1") as string)).toEqual({ chapters: [2, 5], kinds: ["snd-img"] });
  expect(createSelectionStore(storage).get()).toEqual({ chapters: [2, 5], kinds: ["snd-img"] });
});

test("a damaged or foreign saved selection is ignored", () => {
  const read = (raw: string) => createSelectionStore(fakeStorage({ "ek.selection.v1": raw })).get();
  const empty = { chapters: [], kinds: [] };
  expect(read("{oops")).toEqual(empty);
  expect(read('{"chapters":"x","kinds":[1]}')).toEqual(empty);
  expect(read('{"chapters":[1,2,3,4],"kinds":["snd-img","fly"]}')).toEqual({ chapters: [1, 2, 3], kinds: ["snd-img"] });
  expect(createSelectionStore(null).get()).toEqual(empty);
});
