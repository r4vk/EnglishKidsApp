import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 599px)";

/** Phone in portrait: matching uses 3 pairs instead of 4. */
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
