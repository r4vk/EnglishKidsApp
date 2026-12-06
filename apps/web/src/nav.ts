import { useCallback, useEffect, useReducer, useRef } from "react";
import type { ExerciseKind } from "./engine/kinds.js";
import type { SessionResult } from "./exercises/ModuleRunner.js";

/** Screens of the child part. No URL routing: every visit starts at Start, which also unlocks audio. */
export type Screen =
  | { name: "start" }
  | { name: "chapters" }
  | { name: "exercises"; chapterIds: number[] }
  | { name: "module"; chapterIds: number[]; kinds: ExerciseKind[] }
  | { name: "done"; chapterIds: number[]; kinds: ExerciseKind[]; result: SessionResult }
  | { name: "credits" };

export type NavAction = { type: "open"; to: Screen } | { type: "back" };

export function navReducer(screen: Screen, action: NavAction): Screen {
  if (action.type === "open") return action.to;
  switch (screen.name) {
    case "module":
    case "done":
      return { name: "exercises", chapterIds: screen.chapterIds };
    case "exercises":
      return { name: "chapters" };
    default:
      return { name: "start" };
  }
}

/**
 * Screen state wired to browser history, so the Android/browser back button steps back inside the app.
 * The app owns at most one history entry: back pops it and puts it back while the child is not on Start,
 * so a long session does not pile up entries the browser's back button would have to walk through.
 */
export function useNav(): [Screen, (to: Screen) => void, () => void] {
  const [screen, dispatch] = useReducer(navReducer, { name: "start" });
  const current = useRef(screen);
  current.current = screen;
  const guarded = useRef(false);
  useEffect(() => {
    const onPop = () => {
      guarded.current = navReducer(current.current, { type: "back" }).name !== "start";
      if (guarded.current) window.history.pushState(null, "");
      dispatch({ type: "back" });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const open = useCallback((to: Screen) => {
    if (!guarded.current) {
      window.history.pushState(null, "");
      guarded.current = true;
    }
    dispatch({ type: "open", to });
  }, []);
  const back = useCallback(() => window.history.back(), []);
  return [screen, open, back];
}
