const KEY = "ek-stale-chunk-reload";
const WINDOW_MS = 10_000;

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

/** sessionStorage, or an in-memory stand-in when the browser blocks site storage (reading it then throws). */
export function sessionStore(win: Window): Storage {
  try {
    return win.sessionStorage;
  } catch {
    return memoryStorage();
  }
}

/**
 * After a deploy, a page that is still open may ask for a code chunk the new build no longer has. Vite then fires
 * `vite:preloadError`; reloading picks up the new build. At most once per 10 s, so a real outage cannot loop.
 */
export function reloadOnStaleChunk(win: Window, storage: Storage, now: () => number = Date.now): void {
  win.addEventListener("vite:preloadError", (event) => {
    let last = 0;
    try {
      last = Number(storage.getItem(KEY) ?? 0);
    } catch {
      // storage blocked: no memory of an earlier reload, reload anyway
    }
    if (now() - last < WINDOW_MS) return;
    try {
      storage.setItem(KEY, String(now()));
    } catch {
      // as above
    }
    event.preventDefault();
    win.location.reload();
  });
}
