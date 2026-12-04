import { expect, test, vi } from "vitest";
import { reloadOnStaleChunk, sessionStore } from "../src/stale-chunk.js";

function fakeWindow() {
  const target = new EventTarget();
  const reload = vi.fn();
  const win = Object.assign(target, { location: { reload } }) as unknown as Window;
  return { win, reload };
}

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

test("a chunk missing after a deploy reloads the page once", () => {
  const { win, reload } = fakeWindow();
  let t = 1_000_000;
  reloadOnStaleChunk(win, memoryStorage(), () => t);
  const first = new Event("vite:preloadError", { cancelable: true });
  win.dispatchEvent(first);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(first.defaultPrevented).toBe(true);
  t += 2_000;
  win.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
  expect(reload).toHaveBeenCalledTimes(1);
  t += 20_000;
  win.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
  expect(reload).toHaveBeenCalledTimes(2);
});

test("blocked site storage does not stop the app", () => {
  const blocked = Object.defineProperty({}, "sessionStorage", {
    get() {
      throw new DOMException("denied", "SecurityError");
    },
  }) as Window;
  const store = sessionStore(blocked);
  store.setItem("a", "1");
  expect(store.getItem("a")).toBe("1");

  const { win, reload } = fakeWindow();
  const throwing = {
    getItem: () => {
      throw new DOMException("denied", "SecurityError");
    },
    setItem: () => {
      throw new DOMException("denied", "SecurityError");
    },
  } as unknown as Storage;
  reloadOnStaleChunk(win, throwing);
  expect(() => win.dispatchEvent(new Event("vite:preloadError", { cancelable: true }))).not.toThrow();
  expect(reload).toHaveBeenCalledTimes(1);
});
