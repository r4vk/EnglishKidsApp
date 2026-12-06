import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { AudioProvider } from "../src/audio/AudioProvider.js";
import { PROMPTS } from "../src/audio/prompts.js";
import type { SessionResult } from "../src/exercises/ModuleRunner.js";
import { DoneScreen, FANFARE_MS } from "../src/screens/DoneScreen.js";
import { fakePlayer } from "./fakes.js";
import { word } from "./words.js";

afterEach(() => vi.useRealTimers());

const perfect: SessionResult = { total: 2, firstTry: 2, missed: [] };
const withMistakes: SessionResult = { total: 5, firstTry: 3, missed: [word(7, "dog"), word(8, "cat")] };

function renderDone(player = fakePlayer(), result = perfect) {
  const onAgain = vi.fn();
  const onHome = vi.fn();
  const view = render(
    <AudioProvider player={player}>
      <DoneScreen result={result} onAgain={onAgain} onHome={onHome} />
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

test("no mistakes: the star, the fanfare and the full count", () => {
  vi.useFakeTimers();
  const player = fakePlayer();
  const osc = vi.spyOn(player.context, "createOscillator");
  renderDone(player);
  expect(screen.getByTestId("bravo")).toBeInTheDocument();
  expect(osc).toHaveBeenCalled();
  expect(screen.getByRole("img", { name: "2 z 2 za pierwszym razem" })).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Do powtórki" })).not.toBeInTheDocument();
});

test("with mistakes: no star and no fanfare, Brawo at once, the count and the words to repeat", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const player = fakePlayer();
  const osc = vi.spyOn(player.context, "createOscillator");
  renderDone(player, withMistakes);
  expect(screen.queryByTestId("bravo")).not.toBeInTheDocument();
  expect(osc).not.toHaveBeenCalled();
  expect(player.play).toHaveBeenCalledWith(PROMPTS.bravo);
  expect(screen.getByRole("img", { name: "3 z 5 za pierwszym razem" })).toBeInTheDocument();

  const items = within(screen.getByRole("list", { name: "Do powtórki" })).getAllByRole("listitem");
  expect(items.map((li) => li.textContent)).toEqual(["dog", "cat"]);
  expect(items[0]?.querySelector("img")?.getAttribute("src")).toBe("/media/7.svg");
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(within(items[1] as HTMLElement).getByRole("button", { name: "Posłuchaj" }));
  expect(player.play).toHaveBeenCalledWith("/media/8.mp3");
});
