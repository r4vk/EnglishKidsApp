import { act } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { drag, fakeMedia, item, leftIds, stubLayout } from "./layout.js";
import { renderModule, settle } from "./module-helpers.js";

let media: ReturnType<typeof fakeMedia>;
beforeEach(() => stubLayout());
afterEach(() => {
  media?.restore();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test("rotating mid-round finishes only the pairs that were shown", async () => {
  media = fakeMedia(true); // phone in portrait: 3 pairs
  const { onDone } = renderModule("match-img-txt", 3);
  await settle();
  const shown = leftIds();
  expect(shown).toHaveLength(3);

  act(() => media.set(false)); // rotated: a fresh round would now have 4 pairs
  for (const id of shown) drag(item("left", id), item("right", id));
  await settle();

  expect(onDone).not.toHaveBeenCalled();
  const missing = [10, 11, 12, 13].find((id) => !shown.includes(id));
  expect(leftIds()).toContain(missing);
});

test("a phone in landscape counts as a small screen", () => {
  media = fakeMedia(false);
  renderModule("match-img-txt", 3);
  expect(media.queries.some((q) => q.includes("max-height: 499px"))).toBe(true);
});
