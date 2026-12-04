import { useCallback, useRef } from "react";

/** A second tap on the same sticker this soon is the tail of a double tap, not a change of mind. */
export const RETAP_MS = 500;

/** Wraps a toggle so a child's double tap does not select and immediately unselect the same sticker. */
export function useToggleGuard<K>(): (key: K, toggle: () => void) => void {
  const last = useRef<{ key: K; at: number } | null>(null);
  return useCallback((key: K, toggle: () => void) => {
    const now = performance.now();
    if (last.current && last.current.key === key && now - last.current.at < RETAP_MS) return;
    last.current = { key, at: now };
    toggle();
  }, []);
}
