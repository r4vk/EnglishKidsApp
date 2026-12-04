import { expect, type Page } from "@playwright/test";
import type { ExerciseKind } from "../src/engine/kinds.js";

export async function start(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).click();
}

export async function openChapter(page: Page, n: number) {
  await page.getByRole("button", { name: `Rozdział ${n}` }).click();
}

export async function openExercise(page: Page, kind: ExerciseKind) {
  await page.locator(`[data-testid="exercise-card"][data-kind="${kind}"]`).click();
}

const bravo = (page: Page) => page.getByTestId("bravo");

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
  for (let i = 0; i < 40 && !(await bravo(page).isVisible()); i++) await answerChoice(page);
  await expect(bravo(page)).toBeVisible();
}

export async function finishYesNo(page: Page) {
  for (let i = 0; i < 40 && !(await bravo(page).isVisible()); i++) {
    const matches = await page.locator("[data-stimulus]").getAttribute("data-matches");
    await page.getByRole("button", { name: matches === "true" ? "Tak" : "Nie", exact: true }).click();
    await expect(page.locator(".ok-mark")).toHaveCount(0);
  }
  await expect(bravo(page)).toBeVisible();
}

async function centre(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Draws a line from every picture to its partner, round after round, until the reward screen. */
export async function connectAll(page: Page) {
  for (let round = 0; round < 10 && !(await bravo(page).isVisible()); round++) {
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
  await expect(bravo(page)).toBeVisible();
}
