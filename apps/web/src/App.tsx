import { useMemo, useState, useSyncExternalStore } from "react";
import { AudioProvider, usePlayer } from "./audio/AudioProvider.js";
import type { Player } from "./audio/player.js";
import { useContent } from "./content.js";
import { pickReserve } from "./engine/questions.js";
import { ModuleRunner } from "./exercises/ModuleRunner.js";
import { useNav } from "./nav.js";
import { browserProgressStore, type ProgressStore } from "./progress.js";
import { ChaptersScreen } from "./screens/ChaptersScreen.js";
import { CreditsScreen } from "./screens/CreditsScreen.js";
import { DoneScreen } from "./screens/DoneScreen.js";
import { ErrorScreen } from "./screens/ErrorScreen.js";
import { ExercisesScreen } from "./screens/ExercisesScreen.js";
import { StartScreen } from "./screens/StartScreen.js";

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
  const content = useContent();
  const [screen, open, back] = useNav();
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
