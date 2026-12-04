import type { PublicWord } from "@ek/shared";
import { act, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { AudioProvider } from "../src/audio/AudioProvider.js";
import type { ExerciseKind } from "../src/engine/kinds.js";
import { ModuleRunner } from "../src/exercises/ModuleRunner.js";
import { createProgressStore } from "../src/progress.js";
import { fakePlayer } from "./fakes.js";
import { bundle, chapter, word } from "./words.js";

// rng () => 0 makes the queue [dog(2), cat(1)] for chapter 1
export const content = bundle(
  chapter(1, [word(1, "cat"), word(2, "dog")]),
  chapter(2, [word(5, "apple"), word(6, "banana")]),
  chapter(3, [word(10, "red"), word(11, "blue"), word(12, "green"), word(13, "pink")]),
);

export function renderModule(
  kind: ExerciseKind,
  chapterId = 1,
  rng: () => number = () => 0,
  reserve: PublicWord[] = content.chapters.filter((c) => c.id !== chapterId).flatMap((c) => c.words),
) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const player = fakePlayer();
  const progress = createProgressStore(null);
  const onDone = vi.fn();
  const onBack = vi.fn();
  const ch = content.chapters.find((c) => c.id === chapterId)!;
  render(
    <AudioProvider player={player}>
      <ModuleRunner
        chapter={ch}
        kind={kind}
        reserve={reserve}
        progress={progress}
        onDone={onDone}
        onBack={onBack}
        rng={rng}
      />
    </AudioProvider>,
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return { player, progress, onDone, onBack, user };
}

export const stimulusId = () => Number(document.querySelector<HTMLElement>("[data-stimulus]")?.dataset.wordId);
export const option = (id: number) =>
  document.querySelector<HTMLElement>(`[data-option][data-word-id="${id}"]`) as HTMLElement;
export const wrongOption = (id: number) =>
  [...document.querySelectorAll<HTMLElement>("[data-option]")].find((e) => Number(e.dataset.wordId) !== id)!;
export const settle = () => act(async () => vi.advanceTimersByTimeAsync(800));
