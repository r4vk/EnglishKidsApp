import { screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PROMPTS } from "../src/audio/prompts.js";
import { option, renderModule, settle, stimulusId, wrongOption } from "./module-helpers.js";
import { word } from "./words.js";

afterEach(() => vi.useRealTimers());

test("plays the prompt and then the word on start (snd-img)", async () => {
  const { player } = renderModule("snd-img");
  await settle();
  expect(player.play.mock.calls.map((c) => c[0])).toEqual([PROMPTS["snd-img"], "/media/2.mp3"]);
  expect(document.querySelectorAll("[data-option]")).toHaveLength(4);
});

test("a wrong tap shakes and keeps the question until the right answer", async () => {
  const { user } = renderModule("snd-img");
  await settle();
  const wrong = wrongOption(2);
  await user.click(wrong);
  expect(wrong).toHaveClass("oops");
  await settle();
  expect(stimulusId()).toBe(2);
  await user.click(option(2));
  await settle();
  expect(stimulusId()).toBe(1);
});

test("a word put right after a mistake moves on, but the kind earns no star", async () => {
  const { user, onDone, progress } = renderModule("snd-img");
  await settle();
  await user.click(wrongOption(2));
  await user.click(option(2));
  await settle();
  expect(screen.getByRole("img", { name: "1 z 2" })).toBeInTheDocument();
  await user.click(option(1));
  await settle();
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(progress.isDone(1, "snd-img")).toBe(false);
});

test("finishing all words saves the star and calls onDone", async () => {
  const { user, onDone, progress } = renderModule("img-txt");
  await settle();
  await user.click(option(2));
  await settle();
  await user.click(option(1));
  await settle();
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(progress.isDone(1, "img-txt")).toBe(true);
});

test("progress dots show passed words", async () => {
  const { user } = renderModule("snd-img");
  await settle();
  expect(screen.getByRole("img", { name: "0 z 2" })).toBeInTheDocument();
  await user.click(option(2));
  await settle();
  expect(screen.getByRole("img", { name: "1 z 2" })).toBeInTheDocument();
});

test("leaving mid-module saves nothing", async () => {
  const { user, onBack, progress } = renderModule("snd-img");
  await settle();
  await user.click(option(2));
  await user.click(screen.getByRole("button", { name: "Wstecz" }));
  expect(onBack).toHaveBeenCalled();
  expect(progress.isDone(1, "snd-img")).toBe(false);
});

test("ignores taps while the answer animation runs", async () => {
  const { user, onDone } = renderModule("snd-img");
  await settle();
  const right = option(2);
  await user.click(right);
  await user.click(right);
  await user.click(wrongOption(2));
  await settle();
  expect(onDone).not.toHaveBeenCalled();
  expect(stimulusId()).toBe(1);
  await user.click(option(1));
  await settle();
  expect(onDone).toHaveBeenCalledTimes(1);
});

test("txt-img prompt word is not read aloud when tapped", async () => {
  const { user, player } = renderModule("txt-img");
  await settle();
  const stim = document.querySelector<HTMLElement>("[data-stimulus]")!;
  expect(stim).toHaveTextContent("dog");
  player.play.mockClear();
  await user.click(stim);
  expect(player.play).not.toHaveBeenCalled();
});

test("img-snd: speaker plays, check mark answers", async () => {
  const { user, player, onDone } = renderModule("img-snd");
  await settle();
  expect(document.querySelectorAll("[data-option]")).toHaveLength(3);
  const speakers = screen.getAllByRole("button", { name: "Posłuchaj" });
  expect(speakers).toHaveLength(3);
  await user.click(speakers[0]!);
  expect(player.play).toHaveBeenLastCalledWith(expect.stringMatching(/^\/media\/\d+\.mp3$/));
  expect(speakers[0]).toHaveClass("heard");
  await user.click(option(2));
  await settle();
  await user.click(option(1));
  await settle();
  expect(onDone).toHaveBeenCalled();
});

test("distractors come only from the chapter and its prefetched reserve", async () => {
  renderModule("snd-img", 1, () => 0, [word(5, "apple")]);
  await settle();
  const ids = [...document.querySelectorAll<HTMLElement>("[data-option]")].map((e) => Number(e.dataset.wordId));
  expect(ids.sort()).toEqual([1, 2, 5]);
});

test("sound to picture: after a mistake an abc button under the speaker shows how the word is written", async () => {
  const { user } = renderModule("snd-img");
  await settle();
  expect(screen.queryByRole("button", { name: "Pokaż napis" })).not.toBeInTheDocument();
  await user.click(wrongOption(2));
  await settle();
  expect(screen.queryByText("dog")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Pokaż napis" }));
  expect(screen.getByText("dog")).toBeInTheDocument();
  await user.click(option(2));
  await settle();
  expect(screen.queryByRole("button", { name: "Pokaż napis" })).not.toBeInTheDocument();
  expect(screen.queryByText("cat")).not.toBeInTheDocument();
});

test("other kinds give no abc hint after a mistake", async () => {
  for (const kind of ["snd-txt", "img-snd", "txt-img"] as const) {
    const { user, unmount } = renderModule(kind);
    await settle();
    await user.click(wrongOption(stimulusId()));
    await settle();
    expect(screen.queryByRole("button", { name: "Pokaż napis" })).not.toBeInTheDocument();
    unmount();
    vi.useRealTimers();
  }
});
