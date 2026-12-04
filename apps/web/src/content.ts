import { ContentBundle, type PublicWord } from "@ek/shared/public";
import { useCallback, useEffect, useState } from "react";
import type { Player } from "./audio/player.js";

export type ContentState =
  | { status: "loading" }
  | { status: "error"; retry: () => void }
  | { status: "ready"; bundle: ContentBundle };

/** Loads the content bundle once per app start; the service worker answers from cache when offline. */
export function useContent(): ContentState {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ContentState>({ status: "loading" });
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the request on retry
  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    fetch("/api/content")
      .then((r) => {
        if (!r.ok) throw new Error(`content ${r.status}`);
        return r.json();
      })
      .then((json) => live && setState({ status: "ready", bundle: ContentBundle.parse(json) }))
      .catch(() => live && setState({ status: "error", retry }));
    return () => {
      live = false;
    };
  }, [attempt, retry]);

  return state;
}

/** Warms every picture (service worker cache) and decodes every pronunciation the chapter can show (spec 6.5). */
export async function prefetchWords(words: readonly PublicWord[], player: Player): Promise<void> {
  await Promise.allSettled(words.flatMap((w) => [fetch(w.imageUrl).then((r) => r.blob()), player.load(w.audioUrl)]));
}
