import { expect, test } from "vitest";
import { navReducer, type Screen } from "../src/nav.js";

const back = (s: Screen) => navReducer(s, { type: "back" });

test("back from module returns to the chapter's exercises", () => {
  expect(back({ name: "module", chapterId: 3, kind: "snd-img" })).toEqual({ name: "exercises", chapterId: 3 });
  expect(back({ name: "done", chapterId: 3, kind: "snd-img" })).toEqual({ name: "exercises", chapterId: 3 });
});

test("back from exercises returns to chapters", () => {
  expect(back({ name: "exercises", chapterId: 1 })).toEqual({ name: "chapters" });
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
