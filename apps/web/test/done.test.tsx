import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { AudioProvider } from "../src/audio/AudioProvider.js";
import { PROMPTS } from "../src/audio/prompts.js";
import { DoneScreen } from "../src/screens/DoneScreen.js";
import { fakePlayer } from "./fakes.js";

test("done screen says bravo and offers again and home", async () => {
  const player = fakePlayer();
  const onAgain = vi.fn();
  const onHome = vi.fn();
  render(
    <AudioProvider player={player}>
      <DoneScreen onAgain={onAgain} onHome={onHome} />
    </AudioProvider>,
  );
  expect(player.play).toHaveBeenCalledWith(PROMPTS.bravo);
  await userEvent.click(screen.getByRole("button", { name: "Jeszcze raz" }));
  await userEvent.click(screen.getByRole("button", { name: "Ćwiczenia" }));
  expect(onAgain).toHaveBeenCalled();
  expect(onHome).toHaveBeenCalled();
});
