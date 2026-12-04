import { expect, test } from "vitest";
import { startStickers } from "../src/screens/start-stickers.js";

const builtIn = ["b1", "b2", "b3", "b4", "b5", "b6"];

test("startStickers puts covers first, fills with built-in, caps at 6, no duplicates", () => {
  expect(startStickers(["c1", "c2", "c1"], builtIn)).toEqual(["c1", "c2", "b1", "b2", "b3", "b4"]);
  expect(startStickers([], builtIn)).toEqual(builtIn);
  expect(startStickers(["c1", "c2", "c3", "c4", "c5", "c6", "c7"], builtIn)).toEqual([
    "c1",
    "c2",
    "c3",
    "c4",
    "c5",
    "c6",
  ]);
  expect(startStickers(["c1"], builtIn, 3)).toEqual(["c1", "b1", "b2"]);
});
