import { expect, test } from "vitest";
import { hitTest } from "../src/exercises/hit.js";

const boxes = [
  { id: "a", left: 0, top: 0, right: 100, bottom: 100 },
  { id: "b", left: 0, top: 120, right: 100, bottom: 220 },
];

test("finds the box under the point", () => {
  expect(hitTest({ x: 50, y: 150 }, boxes)).toBe("b");
});

test("accepts a point within the slop margin", () => {
  expect(hitTest({ x: 108, y: 50 }, boxes)).toBe("a");
  expect(hitTest({ x: 120, y: 50 }, boxes, 25)).toBe("a");
});

test("returns null far from every box", () => {
  expect(hitTest({ x: 300, y: 50 }, boxes)).toBeNull();
  expect(hitTest({ x: 50, y: 50 }, [])).toBeNull();
});

test("prefers the nearest centre when boxes overlap", () => {
  const overlapping = [
    { id: "a", left: 0, top: 0, right: 100, bottom: 100 },
    { id: "b", left: 50, top: 0, right: 150, bottom: 100 },
  ];
  expect(hitTest({ x: 110, y: 50 }, overlapping)).toBe("b");
  expect(hitTest({ x: 60, y: 50 }, overlapping)).toBe("a");
});
