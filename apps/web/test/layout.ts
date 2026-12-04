import { fireEvent } from "@testing-library/react";
import { vi } from "vitest";

/** Fake layout for matching: left column x 0–100, right column x 300–400, rows 120 px apart. */
export function stubLayout() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const side = this.dataset.side;
    if (!side) return DOMRect.fromRect({ x: 0, y: 0, width: 500, height: 600 });
    const idx = [...document.querySelectorAll(`[data-side="${side}"]`)].indexOf(this);
    return DOMRect.fromRect({ x: side === "left" ? 0 : 300, y: idx * 120, width: 100, height: 100 });
  });
}

export const item = (side: "left" | "right", id: number) =>
  document.querySelector<HTMLElement>(`[data-side="${side}"][data-word-id="${id}"]`) as HTMLElement;

export const centre = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
};

const board = () => document.querySelector<HTMLElement>("[data-testid=exercise]") as HTMLElement;

export function drag(from: HTMLElement, to: HTMLElement, pointerId = 1) {
  fireEvent.pointerDown(from, { pointerId, ...centre(from) });
  fireEvent.pointerMove(board(), { pointerId, ...centre(to) });
  fireEvent.pointerUp(board(), { pointerId, ...centre(to) });
}

export const leftIds = () =>
  [...document.querySelectorAll<HTMLElement>('[data-side="left"]')].map((e) => Number(e.dataset.wordId));

/** Controllable matchMedia: `set(true)` flips every query and notifies listeners. */
export function fakeMedia(initial: boolean) {
  const original = window.matchMedia;
  const listeners = new Set<() => void>();
  const queries: string[] = [];
  let matches = initial;
  window.matchMedia = (query: string) => {
    queries.push(query);
    return {
      get matches() {
        return matches;
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  };
  return {
    queries,
    set(value: boolean) {
      matches = value;
      for (const cb of listeners) cb();
    },
    restore() {
      window.matchMedia = original;
    },
  };
}
