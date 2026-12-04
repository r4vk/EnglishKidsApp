import { screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PROMPTS } from "../src/audio/prompts.js";
import { renderModule, settle } from "./module-helpers.js";

afterEach(() => vi.useRealTimers());

const yes = () => screen.getByRole("button", { name: "Tak" });
const no = () => screen.getByRole("button", { name: "Nie" });
const stimulus = () => document.querySelector<HTMLElement>("[data-stimulus]")!;

test("plays the shown word automatically after the instruction", async () => {
  const { player } = renderModule("yes-no");
  await settle();
  expect(player.play.mock.calls.map((c) => c[0])).toEqual([PROMPTS["yes-no"], "/media/2.mp3"]);
});

test("accepts check when the sound matches", async () => {
  // rng 0 → every pair matches; queue [dog, cat]
  const { user, onDone, onBack } = renderModule("yes-no");
  await settle();
  expect(stimulus().dataset.matches).toBe("true");
  await user.click(yes());
  await settle();
  await user.click(yes());
  await settle();
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(onBack).not.toHaveBeenCalled();
});

test("accepts cross when the sound does not match", async () => {
  // rng 0.9 → every pair is deliberately wrong
  const { user, onDone, player } = renderModule("yes-no", 1, () => 0.9);
  await settle();
  expect(stimulus().dataset.matches).toBe("false");
  const shownAudio = player.play.mock.calls.at(-1)?.[0];
  expect(shownAudio).not.toBe(`/media/${stimulus().dataset.wordId}.mp3`);
  await user.click(no());
  await settle();
  await user.click(no());
  await settle();
  expect(onDone).toHaveBeenCalledTimes(1);
});

test("a wrong judgement flags the word and allows the other button", async () => {
  const { user, onDone } = renderModule("yes-no");
  await settle();
  await user.click(no());
  expect(no()).toHaveClass("oops");
  await user.click(yes());
  await settle();
  await user.click(yes());
  await settle();
  expect(onDone).not.toHaveBeenCalled(); // dog comes back
  await user.click(yes());
  await settle();
  expect(onDone).toHaveBeenCalledTimes(1);
});

test("the speaker repeats the shown word", async () => {
  const { user, player } = renderModule("yes-no");
  await settle();
  player.play.mockClear();
  await user.click(screen.getByRole("button", { name: "Posłuchaj" }));
  expect(player.play).toHaveBeenCalledWith("/media/2.mp3");
});
