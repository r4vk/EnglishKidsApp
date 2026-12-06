import { expect, test } from "vitest";
import { navReducer, type Screen } from "../src/nav.js";

const back = (s: Screen) => navReducer(s, { type: "back" });

test("back from a session returns to the exercises of the same chapters", () => {
  const exercises = { name: "exercises", chapterIds: [3, 1] };
  expect(back({ name: "module", chapterIds: [3, 1], kinds: ["snd-img"] })).toEqual(exercises);
  expect(
    back({
      name: "done",
      chapterIds: [3, 1],
      kinds: ["snd-img", "yes-no"],
      result: { total: 2, firstTry: 2, missed: [] },
    }),
  ).toEqual(exercises);
});

test("back from exercises returns to chapters", () => {
  expect(back({ name: "exercises", chapterIds: [1] })).toEqual({ name: "chapters" });
});

test("back from chapters and credits returns to start", () => {
  expect(back({ name: "chapters" })).toEqual({ name: "start" });
  expect(back({ name: "credits" })).toEqual({ name: "start" });
});

test("back from start stays on start", () => {
  expect(back({ name: "start" })).toEqual({ name: "start" });
});

test("open replaces the screen", () => {
  expect(navReducer({ name: "start" }, { type: "open", to: { name: "credits" } })).toEqual({ name: "credits" });
});
