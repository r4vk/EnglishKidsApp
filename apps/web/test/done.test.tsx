import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { AudioProvider } from "../src/audio/AudioProvider.js";
import { PROMPTS } from "../src/audio/prompts.js";
import { DoneScreen, FANFARE_MS } from "../src/screens/DoneScreen.js";
import { fakePlayer } from "./fakes.js";

afterEach(() => vi.useRealTimers());

function renderDone(player = fakePlayer()) {
  const onAgain = vi.fn();
  const onHome = vi.fn();
  const view = render(
    <AudioProvider player={player}>
      <DoneScreen onAgain={onAgain} onHome={onHome} />
    </AudioProvider>,
  );
  return { player, onAgain, onHome, view };
}

test("done screen offers again and home", async () => {
  const { onAgain, onHome } = renderDone();
  await userEvent.click(screen.getByRole("button", { name: "Jeszcze raz" }));
  await userEvent.click(screen.getByRole("button", { name: "Ćwiczenia" }));
  expect(onAgain).toHaveBeenCalled();
  expect(onHome).toHaveBeenCalled();
});

test("the fanfare plays first, then Brawo", () => {
  vi.useFakeTimers();
  const player = fakePlayer();
  const osc = vi.spyOn(player.context, "createOscillator");
  renderDone(player);
  expect(osc).toHaveBeenCalled();
  expect(player.play).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(FANFARE_MS));
  expect(player.play).toHaveBeenCalledWith(PROMPTS.bravo);
});

test("leaving the reward before Brawo starts keeps it silent", () => {
  vi.useFakeTimers();
  const { player, view } = renderDone();
  view.unmount();
  act(() => vi.advanceTimersByTime(FANFARE_MS));
  expect(player.play).not.toHaveBeenCalled();
});
