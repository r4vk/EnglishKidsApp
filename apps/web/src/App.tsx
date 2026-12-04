import { useState, useSyncExternalStore } from "react";
import { AudioProvider, usePlayer } from "./audio/AudioProvider.js";
import type { Player } from "./audio/player.js";
import { useContent } from "./content.js";
import { useNav } from "./nav.js";
import { browserProgressStore, type ProgressStore } from "./progress.js";
import { ChaptersScreen } from "./screens/ChaptersScreen.js";
import { CreditsScreen } from "./screens/CreditsScreen.js";
import { ErrorScreen } from "./screens/ErrorScreen.js";
import { ExercisesScreen } from "./screens/ExercisesScreen.js";
import { StartScreen } from "./screens/StartScreen.js";
import { Frame } from "./ui/Frame.js";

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
          progress={progress}
          onBack={back}
          onPick={(kind) => open({ name: "module", chapterId: chapter.id, kind })}
        />
      );
    }
    default:
      // module and done screens arrive with the exercises (Task 7)
      return (
        <Frame onBack={back}>
          <span />
        </Frame>
      );
  }
}
