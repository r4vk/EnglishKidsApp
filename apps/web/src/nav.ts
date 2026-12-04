import { useCallback, useEffect, useReducer } from "react";
import type { ExerciseKind } from "./engine/kinds.js";

/** Screens of the child part. No URL routing: every visit starts at Start, which also unlocks audio. */
export type Screen =
  | { name: "start" }
  | { name: "chapters" }
  | { name: "exercises"; chapterId: number }
  | { name: "module"; chapterId: number; kind: ExerciseKind }
  | { name: "done"; chapterId: number; kind: ExerciseKind }
  | { name: "credits" };

export type NavAction = { type: "open"; to: Screen } | { type: "back" };

export function navReducer(screen: Screen, action: NavAction): Screen {
  if (action.type === "open") return action.to;
  switch (screen.name) {
    case "module":
    case "done":
      return { name: "exercises", chapterId: screen.chapterId };
    case "exercises":
      return { name: "chapters" };
    default:
      return { name: "start" };
  }
}

/** Screen state wired to browser history, so the Android/browser back button steps back inside the app. */
export function useNav(): [Screen, (to: Screen) => void, () => void] {
  const [screen, dispatch] = useReducer(navReducer, { name: "start" });
  useEffect(() => {
    const onPop = () => dispatch({ type: "back" });
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const open = useCallback((to: Screen) => {
    window.history.pushState(null, "");
    dispatch({ type: "open", to });
  }, []);
  const back = useCallback(() => window.history.back(), []);
  return [screen, open, back];
}
