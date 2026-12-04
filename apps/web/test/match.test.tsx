import type { PublicWord } from "@ek/shared";
import { fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AudioProvider } from "../src/audio/AudioProvider.js";
import { poolFor } from "../src/engine/questions.js";
import { MatchExercise } from "../src/exercises/MatchExercise.js";
import { fakePlayer } from "./fakes.js";
import { bundle, chapter, word } from "./words.js";

const words = [word(1, "cat"), word(2, "dog"), word(3, "fish")];
const content = bundle(chapter(1, words));

// Fake layout: left column x 0–100, right column x 300–400, rows 120 px apart.
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const side = this.dataset.side;
    if (!side) return DOMRect.fromRect({ x: 0, y: 0, width: 500, height: 600 });
    const idx = [...document.querySelectorAll(`[data-side="${side}"]`)].indexOf(this);
    return DOMRect.fromRect({ x: side === "left" ? 0 : 300, y: idx * 120, width: 100, height: 100 });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function setup(
  round: PublicWord[],
  passed: PublicWord[] = [],
  kind: "match-img-txt" | "match-img-snd" = "match-img-txt",
) {
  const player = fakePlayer();
  const props = {
    onCorrect: vi.fn(),
    onWrong: vi.fn(),
    onRoundDone: vi.fn(),
  };
  render(
    <AudioProvider player={player}>
      <MatchExercise
        kind={kind}
        round={round}
        pool={poolFor(content, 1)}
        passed={passed}
        introDone
        rng={() => 0}
        {...props}
      />
    </AudioProvider>,
  );
  return { player, ...props };
}

const item = (side: "left" | "right", id: number) =>
  document.querySelector<HTMLElement>(`[data-side="${side}"][data-word-id="${id}"]`)!;
const centre = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
};
const board = () => document.querySelector<HTMLElement>("[data-testid=exercise]")!;

function drag(from: HTMLElement, to: HTMLElement) {
  fireEvent.pointerDown(from, { pointerId: 1, ...centre(from) });
  fireEvent.pointerMove(board(), { pointerId: 1, ...centre(to) });
  fireEvent.pointerUp(board(), { pointerId: 1, ...centre(to) });
}

test("a correct line stays and marks both items", () => {
  const { onCorrect, onWrong } = setup(words);
  drag(item("left", 1), item("right", 1));
  expect(onCorrect).toHaveBeenCalledWith(1);
  expect(onWrong).not.toHaveBeenCalled();
  expect(item("left", 1)).toHaveClass("linked");
  expect(item("right", 1)).toHaveClass("linked");
  expect(document.querySelectorAll("path.link")).toHaveLength(1);
});

test("a wrong line snaps back and flags the dragged word", async () => {
  const { onWrong, onCorrect } = setup(words);
  drag(item("left", 1), item("right", 2));
  expect(onWrong).toHaveBeenCalledWith(1);
  expect(onCorrect).not.toHaveBeenCalled();
  expect(item("left", 1)).not.toHaveClass("linked");
  expect(document.querySelectorAll("path.link")).toHaveLength(0);
});

test("dragging from right to left works too", () => {
  const { onCorrect } = setup(words);
  drag(item("right", 3), item("left", 3));
  expect(onCorrect).toHaveBeenCalledWith(3);
});

test("dropping nowhere is not a mistake", () => {
  const { onWrong } = setup(words);
  const from = item("left", 1);
  fireEvent.pointerDown(from, { pointerId: 1, ...centre(from) });
  fireEvent.pointerMove(board(), { pointerId: 1, clientX: 200, clientY: 500 });
  fireEvent.pointerUp(board(), { pointerId: 1, clientX: 200, clientY: 500 });
  expect(onWrong).not.toHaveBeenCalled();
});

test("the round ends after every pair is connected", async () => {
  const { onRoundDone } = setup(words);
  for (const id of [1, 2, 3]) drag(item("left", id), item("right", id));
  expect(onRoundDone).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(800);
  expect(onRoundDone).toHaveBeenCalledTimes(1);
});

test("fillers are never flagged", () => {
  const { onWrong } = setup([words[0]!], [words[1]!, words[2]!]);
  expect(document.querySelectorAll('[data-side="left"]')).toHaveLength(3);
  drag(item("left", 2), item("right", 3));
  expect(onWrong).not.toHaveBeenCalled();
  drag(item("left", 1), item("right", 3));
  expect(onWrong).toHaveBeenCalledWith(1);
});

test("tapping a picture plays its word", () => {
  const { player } = setup(words);
  const pic = item("left", 2);
  fireEvent.pointerDown(pic, { pointerId: 1, ...centre(pic) });
  fireEvent.pointerUp(board(), { pointerId: 1, ...centre(pic) });
  expect(player.play).toHaveBeenCalledWith("/media/2.mp3");
});

test("img-snd shows speakers on the right that play when tapped", () => {
  const { player } = setup(words, [], "match-img-snd");
  const spk = item("right", 3);
  expect(spk).toHaveClass("speaker");
  fireEvent.pointerDown(spk, { pointerId: 1, ...centre(spk) });
  fireEvent.pointerUp(board(), { pointerId: 1, ...centre(spk) });
  expect(player.play).toHaveBeenCalledWith("/media/3.mp3");
});

test("a second finger does not hijack the line", () => {
  const { onWrong, onCorrect } = setup(words);
  const a = item("left", 1);
  const b = item("left", 2);
  fireEvent.pointerDown(a, { pointerId: 1, ...centre(a) });
  fireEvent.pointerDown(b, { pointerId: 2, ...centre(b) });
  fireEvent.pointerMove(board(), { pointerId: 2, ...centre(item("right", 3)) });
  fireEvent.pointerUp(board(), { pointerId: 2, ...centre(item("right", 3)) });
  expect(onWrong).not.toHaveBeenCalled();
  fireEvent.pointerMove(board(), { pointerId: 1, ...centre(item("right", 1)) });
  fireEvent.pointerUp(board(), { pointerId: 1, ...centre(item("right", 1)) });
  expect(onCorrect).toHaveBeenCalledWith(1);
  expect(onWrong).not.toHaveBeenCalled();
});

test("in match-img-snd a picture does not give its word away", () => {
  const { player } = setup(words, [], "match-img-snd");
  const pic = item("left", 2);
  fireEvent.pointerDown(pic, { pointerId: 1, ...centre(pic) });
  fireEvent.pointerUp(board(), { pointerId: 1, ...centre(pic) });
  expect(player.play).not.toHaveBeenCalled();
});
