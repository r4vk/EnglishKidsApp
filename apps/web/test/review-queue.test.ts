import { describe, expect, test } from "vitest";
import { nextQueue } from "../src/admin/review.js";
import { word } from "./admin-fakes.js";

const ready = (id: number) => word({ id, text: `w${id}`, status: "needs_review" });

describe("review queue", () => {
  test("nextQueue keeps the order of the list", () => {
    const words = [ready(3), word({ id: 4, status: "pending" }), ready(1), ready(2)];
    expect(nextQueue([], words, [])).toEqual([3, 1, 2]);
  });

  test("nextQueue skips words without English", () => {
    expect(nextQueue([], [ready(1), { ...ready(2), text: null }], [])).toEqual([1]);
  });

  test("nextQueue appends newly ready words at the end", () => {
    // Word 1 came ready later but sits first in the list: the word on screen (2) stays first.
    expect(nextQueue([2, 3], [ready(1), ready(2), ready(3)], [])).toEqual([2, 3, 1]);
  });

  test("nextQueue moves a skipped word to the end", () => {
    expect(nextQueue([1, 2, 3], [ready(1), ready(2), ready(3)], [1])).toEqual([2, 3, 1]);
  });

  test("nextQueue drops words that are no longer waiting", () => {
    const words = [
      { ...ready(1), status: "approved" as const },
      ready(2),
      { ...ready(3), status: "processing" as const },
    ];
    expect(nextQueue([1, 2, 3], words, [])).toEqual([2]);
    expect(nextQueue([1, 2], [ready(2)], [])).toEqual([2]); // 1 was deleted
  });

  test("nextQueue keeps the word on screen while the admin fixes it", () => {
    const reworked = { ...ready(1), status: "processing" as const };
    expect(nextQueue([1, 2], [reworked, ready(2)], [])).toEqual([1, 2]);
    expect(nextQueue([1, 2], [{ ...ready(1), status: "approved" as const }, ready(2)], [])).toEqual([2]);
    expect(nextQueue([1, 2], [reworked, ready(2)], [1])).toEqual([2]); // skipped while not ready: off the queue
    expect(nextQueue([2, 1], [reworked, ready(2)], [])).toEqual([2]); // only the word on screen stays
  });
});
