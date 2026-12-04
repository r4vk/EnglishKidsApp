import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 599px), (max-height: 499px)";

/** A phone in either orientation: matching uses 3 pairs instead of 4, so the board fits without scrolling. */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(QUERY).matches,
  );
}
