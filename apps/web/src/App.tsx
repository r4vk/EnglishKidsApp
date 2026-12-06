import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AudioProvider, usePlayer } from "./audio/AudioProvider.js";
import type { Player } from "./audio/player.js";
import { useContent } from "./content.js";
import { pickReserve } from "./engine/questions.js";
import { createSelectionStore, type SelectionStore, sessionWords } from "./engine/selection.js";
import { ModuleRunner } from "./exercises/ModuleRunner.js";
import { type Screen, useNav } from "./nav.js";
import { createProgressStore, type ProgressStore } from "./progress.js";
import { ChaptersScreen } from "./screens/ChaptersScreen.js";
import { CreditsScreen } from "./screens/CreditsScreen.js";
import { DoneScreen } from "./screens/DoneScreen.js";
import { ErrorScreen } from "./screens/ErrorScreen.js";
import { ExercisesScreen } from "./screens/ExercisesScreen.js";
import { StartScreen } from "./screens/StartScreen.js";

/** How long after a screen change the second tap of a double tap is ignored. */
export const TAP_GUARD_MS = 500;
/** How close (px) to the tap that changed the screen a new tap must land to count as its double. */
const SAME_SPOT_PX = 40;

/**
 * A child often double-taps. The second tap lands on whatever replaced the first target, e.g. an exercise tile
 * where the chapter card was. Right after a screen change a click is dropped if it is the 2nd+ of a multi-click
 * (`detail > 1`, desktop/Android) or lands on the same spot as the tap that changed the screen (iOS reports both
 * taps as single clicks). Taps elsewhere, and any tap after TAP_GUARD_MS, always go through.
 */
function TapGuard({ screenKey, children }: { screenKey: unknown; children: ReactNode }) {
  const changedAt = useRef(0);
  const lastTap = useRef<{ x: number; y: number } | null>(null);
  const trigger = useRef<{ x: number; y: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the timestamp must move whenever the screen changes
  useEffect(() => {
    changedAt.current = performance.now();
    trigger.current = lastTap.current;
  }, [screenKey]);
  const onClickCapture = (e: MouseEvent) => {
    const recent = performance.now() - changedAt.current < TAP_GUARD_MS;
    const t = trigger.current;
    // (0, 0) means "no position" (keyboard activation, synthetic clicks): only real taps are compared.
    const placed = e.clientX !== 0 || e.clientY !== 0;
    const sameSpot = placed && t !== null && Math.hypot(e.clientX - t.x, e.clientY - t.y) < SAME_SPOT_PX;
    if (recent && (e.detail > 1 || sameSpot)) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    lastTap.current = placed ? { x: e.clientX, y: e.clientY } : null;
  };
  return (
    <div style={{ display: "contents" }} onClickCapture={onClickCapture}>
      {children}
    </div>
  );
}

/** Tests inject a fake player and in-memory progress and selection stores. */
export function App({
  player,
  progress,
  selection,
}: {
  player?: Player;
  progress?: ProgressStore;
  selection?: SelectionStore;
}) {
  const [store] = useState(() => progress ?? createProgressStore());
  const [choice] = useState(() => selection ?? createSelectionStore());
  return (
    <AudioProvider player={player}>
      <Child store={store} choice={choice} />
    </AudioProvider>
  );
}

function Child({ store, choice }: { store: ProgressStore; choice: SelectionStore }) {
  const [screen, open, back] = useNav();
  return (
    <TapGuard screenKey={screen}>
      <ChildScreen store={store} choice={choice} screen={screen} open={open} back={back} />
    </TapGuard>
  );
}

function ChildScreen({
  store,
  choice,
  screen,
  open,
  back,
}: {
  store: ProgressStore;
  choice: SelectionStore;
  screen: Screen;
  open: (to: Screen) => void;
  back: () => void;
}) {
  const content = useContent();
  const player = usePlayer();
  const progress = useSyncExternalStore(store.subscribe, store.get);
  const ready = content.status === "ready" ? content.bundle : null;
  const openIds = "chapterIds" in screen ? screen.chapterIds.join(",") : "";
  // Stays the same while the child moves between the menu, a session and the reward of the same chapters.
  const reserve = useMemo(
    () => (ready && openIds ? pickReserve(ready, openIds.split(",").map(Number), Math.random) : []),
    [ready, openIds],
  );

  if (content.status === "loading") return <div className="screen" />;
  if (content.status === "error") return <ErrorScreen retry={content.retry} />;
  const { bundle } = content;
  const chaptersOf = (ids: readonly number[]) => bundle.chapters.filter((c) => ids.includes(c.id));
  const chaptersScreen = (
    <ChaptersScreen
      bundle={bundle}
      progress={progress}
      initial={choice.get().chapters}
      onNext={(chapterIds) => {
        choice.set({ ...choice.get(), chapters: chapterIds });
        open({ name: "exercises", chapterIds });
      }}
    />
  );

  switch (screen.name) {
    case "start":
      return (
        <StartScreen
          bundle={bundle}
          onStart={() => {
            void player.unlock();
            open({ name: "chapters" });
          }}
          onCredits={() => open({ name: "credits" })}
        />
      );
    case "credits":
      return <CreditsScreen onBack={back} />;
    case "chapters":
      return chaptersScreen;
    case "exercises": {
      const chapters = chaptersOf(screen.chapterIds);
      if (chapters.length === 0) return chaptersScreen;
      return (
        <ExercisesScreen
          chapters={chapters}
          reserve={reserve}
          progress={progress}
          initial={choice.get().kinds}
          onBack={back}
          onStart={(kinds) => {
            choice.set({ ...choice.get(), kinds });
            open({ name: "module", chapterIds: screen.chapterIds, kinds });
          }}
        />
      );
    }
    case "module": {
      const words = sessionWords(bundle, screen.chapterIds);
      if (words.length === 0) return null;
      const { chapterIds, kinds } = screen;
      return (
        <ModuleRunner
          words={words}
          chapterIds={chapterIds}
          kinds={kinds}
          reserve={reserve}
          progress={store}
          onBack={back}
          onDone={(result) => open({ name: "done", chapterIds, kinds, result })}
        />
      );
    }
    case "done":
      return (
        <DoneScreen
          result={screen.result}
          onAgain={() => open({ name: "module", chapterIds: screen.chapterIds, kinds: screen.kinds })}
          onHome={back}
        />
      );
  }
}
