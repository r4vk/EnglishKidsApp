import { screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PROMPTS } from "../src/audio/prompts.js";
import { option, renderSession, settle, stimulusId } from "./module-helpers.js";

afterEach(() => vi.useRealTimers());

const kindShown = () => screen.getByTestId("exercise").dataset.kind;
async function answer(user: { click: (el: Element) => Promise<void> }) {
  await user.click(option(stimulusId()));
  await settle();
}

test("a session over two chapters asks every word of both", async () => {
  const { user, onDone } = renderSession(["snd-img"], [1, 3]);
  await settle();
  expect(screen.getByRole("img", { name: "0 z 6" })).toBeInTheDocument();
  for (let i = 0; i < 6; i++) await answer(user);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test("a mixed session switches kind after a block and plays the new kind's instruction", async () => {
  const { user, player } = renderSession(["snd-img", "img-txt"], [1, 3]);
  await settle();
  expect(kindShown()).toBe("snd-img");
  for (let i = 0; i < 4; i++) {
    expect(kindShown()).toBe("snd-img");
    await answer(user);
  }
  expect(kindShown()).toBe("img-txt");
  expect(player.play.mock.calls.map((c) => c[0])).toContain(PROMPTS["img-txt"]);
  expect(screen.getByRole("button", { name: "Powtórz polecenie" })).toBeInTheDocument();
});

test("two kinds with the same instruction still start the next block", async () => {
  // img-snd and txt-snd share "pick-sound": the second block must not wait for a prompt that never replays.
  const { user, onDone } = renderSession(["img-snd", "txt-snd"], [1, 3]);
  await settle();
  for (let i = 0; i < 4; i++) await answer(user);
  expect(kindShown()).toBe("txt-snd");
  await answer(user);
  await answer(user);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test("finishing marks every chosen chapter with every kind the session used", async () => {
  const { user, progress } = renderSession(["snd-img", "img-txt", "txt-img"], [1, 3]);
  await settle();
  for (let i = 0; i < 6; i++) await answer(user);
  for (const id of [1, 3]) {
    expect(progress.isDone(id, "snd-img")).toBe(true);
    expect(progress.isDone(id, "img-txt")).toBe(true);
    expect(progress.isDone(id, "txt-img")).toBe(false); // 6 words: the third block never came
  }
  expect(progress.isDone(2, "snd-img")).toBe(false);
});

test("when the last block ends with the last word, the next kind neither starts nor gets a star", async () => {
  const { user, player, progress, onDone } = renderSession(["snd-img", "img-txt"], [3]); // exactly 4 words
  await settle();
  for (let i = 0; i < 4; i++) await answer(user);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(progress.isDone(3, "snd-img")).toBe(true);
  expect(progress.isDone(3, "img-txt")).toBe(false);
  expect(player.play.mock.calls.map((c) => c[0])).not.toContain(PROMPTS["img-txt"]);
});
