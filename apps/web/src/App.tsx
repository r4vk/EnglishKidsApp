import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AudioProvider, usePlayer } from "./audio/AudioProvider.js";
import type { Player } from "./audio/player.js";
import { useContent } from "./content.js";
import { pickReserve } from "./engine/questions.js";
import { ModuleRunner } from "./exercises/ModuleRunner.js";
import { type Screen, useNav } from "./nav.js";
import { browserProgressStore, type ProgressStore } from "./progress.js";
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

/** Tests inject a fake player and an in-memory progress store. */
export function App({ player, progress }: { player?: Player; progress?: ProgressStore }) {
  const [store] = useState(() => progress ?? browserProgressStore());
  return (
    <AudioProvider player={player}>
      <Child store={store} />
    </AudioProvider>
  );
}

function Child({ store }: { store: ProgressStore }) {
  const [screen, open, back] = useNav();
  return (
    <TapGuard screenKey={screen}>
      <ChildScreen store={store} screen={screen} open={open} back={back} />
    </TapGuard>
  );
}

function ChildScreen({
  store,
  screen,
  open,
  back,
}: {
  store: ProgressStore;
  screen: Screen;
  open: (to: Screen) => void;
  back: () => void;
}) {
  const content = useContent();
  const player = usePlayer();
  const progress = useSyncExternalStore(store.subscribe, store.get);
  const ready = content.status === "ready" ? content.bundle : null;
  const openChapterId = "chapterId" in screen ? screen.chapterId : null;
  // Stays the same while the child moves between the menu, a module and the reward of one chapter.
  const reserve = useMemo(
    () => (ready && openChapterId !== null ? pickReserve(ready, openChapterId, Math.random) : []),
    [ready, openChapterId],
  );

  if (content.status === "loading") return <div className="screen" />;
  if (content.status === "error") return <ErrorScreen retry={content.retry} />;
  const { bundle } = content;
  const chapterOf = (id: number) => bundle.chapters.find((c) => c.id === id);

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
      return (
        <ChaptersScreen
          bundle={bundle}
          progress={progress}
          onOpen={(chapterId) => open({ name: "exercises", chapterId })}
        />
      );
    case "exercises": {
      const chapter = chapterOf(screen.chapterId);
      if (!chapter)
        return (
          <ChaptersScreen
            bundle={bundle}
            progress={progress}
            onOpen={(id) => open({ name: "exercises", chapterId: id })}
          />
        );
      return (
        <ExercisesScreen
          chapter={chapter}
          reserve={reserve}
          progress={progress}
          onBack={back}
          onPick={(kind) => open({ name: "module", chapterId: chapter.id, kind })}
        />
      );
    }
    case "module": {
      const chapter = chapterOf(screen.chapterId);
      if (!chapter) return null;
      const { kind } = screen;
      return (
        <ModuleRunner
          chapter={chapter}
          kind={kind}
          reserve={reserve}
          progress={store}
          onBack={back}
          onDone={() => open({ name: "done", chapterId: chapter.id, kind })}
        />
      );
    }
    case "done":
      return (
        <DoneScreen
          onAgain={() => open({ name: "module", chapterId: screen.chapterId, kind: screen.kind })}
          onHome={back}
        />
      );
  }
}
