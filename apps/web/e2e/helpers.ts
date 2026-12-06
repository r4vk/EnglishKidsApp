import { expect, type Locator, type Page } from "@playwright/test";
import type { ExerciseKind } from "../src/engine/kinds.js";

export async function start(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).click();
}

/** Leaves exactly `wanted` pressed among `stickers` (within one visit the app keeps the choice), one tap each. */
async function choose(stickers: Locator, wanted: (el: Locator) => Promise<boolean>) {
  for (const el of await stickers.all()) {
    const want = await wanted(el);
    if ((await el.getAttribute("aria-pressed")) !== String(want)) {
      await el.click();
      await expect(el).toHaveAttribute("aria-pressed", String(want));
    }
  }
}

/** Chooses these chapters (and no others), then ▶. */
export async function openChapters(page: Page, ...numbers: number[]) {
  const names = numbers.map((n) => `Rozdział ${n}`);
  await choose(page.getByRole("button", { name: /^Rozdział \d+$/ }), async (el) =>
    names.includes((await el.getAttribute("aria-label")) ?? ""),
  );
  await page.getByRole("button", { name: "Dalej" }).click();
}

export async function openChapter(page: Page, n: number) {
  await openChapters(page, n);
}

/** Chooses these exercise kinds (and no others), then ▶. */
export async function openExercises(page: Page, ...kinds: ExerciseKind[]) {
  await choose(page.locator('[data-testid="exercise-card"]'), async (el) =>
    kinds.includes((await el.getAttribute("data-kind")) as ExerciseKind),
  );
  // ▶ sits where the previous ▶ was: a tap there right after the screen changed is taken for a double tap.
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Zaczynamy" }).click();
}

export async function openExercise(page: Page, kind: ExerciseKind) {
  await openExercises(page, kind);
}

/** The end-of-session screen; the star sticker on it shows only after a session without a mistake. */
const doneScreen = (page: Page) => page.getByTestId("done");

async function stimulusId(page: Page) {
  return page.locator("[data-stimulus]").getAttribute("data-word-id");
}

/** Taps the option matching the stimulus and waits until the next question (or the reward) is up. */
export async function answerChoice(page: Page) {
  const id = await stimulusId(page);
  await page.locator(`[data-option][data-word-id="${id}"]`).click();
  await expect(page.locator(".ok-mark")).toHaveCount(0);
}

export async function answerWrong(page: Page) {
  const id = await stimulusId(page);
  await page.locator(`[data-option]:not([data-word-id="${id}"])`).first().click();
}

export async function finishChoice(page: Page) {
  for (let i = 0; i < 40 && !(await doneScreen(page).isVisible()); i++) await answerChoice(page);
  await expect(doneScreen(page)).toBeVisible();
}

export async function finishYesNo(page: Page) {
  for (let i = 0; i < 40 && !(await doneScreen(page).isVisible()); i++) {
    const matches = await page.locator("[data-stimulus]").getAttribute("data-matches");
    await page.getByRole("button", { name: matches === "true" ? "Tak" : "Nie", exact: true }).click();
    await expect(page.locator(".ok-mark")).toHaveCount(0);
  }
  await expect(doneScreen(page)).toBeVisible();
}

async function centre(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Draws a line from every picture to its partner, round after round, until the reward screen. */
export async function connectAll(page: Page) {
  for (let round = 0; round < 10 && !(await doneScreen(page).isVisible()); round++) {
    const ids = await page
      .locator('[data-side="left"]')
      .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.wordId));
    for (const id of ids) {
      const from = await centre(page, `[data-side="left"][data-word-id="${id}"]`);
      const to = await centre(page, `[data-side="right"][data-word-id="${id}"]`);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 6 });
      await page.mouse.up();
      await expect(page.locator(`[data-side="left"][data-word-id="${id}"]`)).toHaveClass(/linked/);
    }
    await expect(page.locator('[data-side="left"].linked')).toHaveCount(0);
  }
  await expect(doneScreen(page)).toBeVisible();
}
