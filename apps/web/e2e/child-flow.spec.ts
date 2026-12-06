import { expect, test } from "@playwright/test";
import {
  answerWrong,
  connectAll,
  finishChoice,
  finishYesNo,
  openChapter,
  openChapters,
  openExercise,
  openExercises,
  start,
} from "./helpers.js";

test("child completes a choice module without a mistake and earns a star", async ({ page }) => {
  await start(page);
  await openChapter(page, 1);
  await openExercise(page, "snd-img");
  await finishChoice(page);
  await expect(page.getByTestId("bravo")).toBeVisible();

  await page.getByRole("button", { name: "Ćwiczenia" }).click();
  await expect(page.locator('[data-kind="snd-img"]')).toHaveAttribute("data-done", "true");
  await page.getByRole("button", { name: "Wstecz" }).click();
  await expect(page.getByRole("button", { name: "Rozdział 1" }).getByLabel("1 z 5 gwiazdek")).toBeVisible();
});

test("a mistake shows the abc hint, costs the star and puts the word on the summary", async ({ page }) => {
  await start(page);
  await openChapter(page, 1);
  await openExercise(page, "snd-img");
  await answerWrong(page);
  await expect(page.locator(".oops")).toHaveCount(1);
  await page.getByRole("button", { name: "Pokaż napis" }).click();
  const text = await page.locator(".hint-word").textContent();
  await finishChoice(page);

  await expect(page.getByTestId("bravo")).toHaveCount(0);
  const repeat = page.getByRole("list", { name: "Do powtórki" }).getByRole("listitem");
  await expect(repeat).toHaveCount(1);
  await expect(repeat).toHaveText(text ?? "");
  await page.getByRole("button", { name: "Ćwiczenia" }).click();
  await expect(page.locator('[data-kind="snd-img"]')).toHaveAttribute("data-done", "false");
});

test("child completes the line matching module", async ({ page }) => {
  await start(page);
  await openChapter(page, 1);
  await openExercise(page, "match-img-txt");
  await connectAll(page);
});

test("the yes-no warm-up can be finished", async ({ page }) => {
  await start(page);
  await openChapter(page, 2);
  await openExercise(page, "yes-no");
  await finishYesNo(page);
});

test("a sound-answer module can be finished", async ({ page }) => {
  await start(page);
  await openChapter(page, 2);
  await openExercise(page, "txt-snd");
  await finishChoice(page);
});

test("leaving mid-module gives no star", async ({ page }) => {
  await start(page);
  await openChapter(page, 2);
  await openExercise(page, "img-txt");
  await page.locator("[data-option]").first().waitFor();
  await page.getByRole("button", { name: "Wstecz" }).click();
  await expect(page.locator('[data-kind="img-txt"]')).toHaveAttribute("data-done", "false");
});

test("child mixes two chapters and two kinds; both chapters get the stars", async ({ page }) => {
  await start(page);
  await openChapters(page, 1, 2);
  await openExercises(page, "snd-img", "img-txt");
  await expect(page.getByTestId("exercise")).toHaveAttribute("data-kind", "snd-img");
  await finishChoice(page);

  await page.getByRole("button", { name: "Ćwiczenia" }).click();
  for (const kind of ["snd-img", "img-txt"]) {
    await expect(page.locator(`[data-kind="${kind}"]`)).toHaveAttribute("data-done", "true");
  }
  await page.getByRole("button", { name: "Wstecz" }).click();
  for (const n of [1, 2]) {
    await expect(page.getByRole("button", { name: `Rozdział ${n}` })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: `Rozdział ${n}` }).getByLabel("1 z 5 gwiazdek")).toBeVisible();
  }
});

test("closing or reloading the site forgets the stars and the choice", async ({ page }) => {
  await start(page);
  await openChapter(page, 1);
  await openExercise(page, "snd-img");
  await finishChoice(page);
  await page.getByRole("button", { name: "Ćwiczenia" }).click();
  await expect(page.locator('[data-kind="snd-img"]')).toHaveAttribute("data-done", "true");

  await page.reload();
  await start(page);
  const ch1 = page.getByRole("button", { name: "Rozdział 1" });
  await expect(ch1).toHaveAttribute("aria-pressed", "false");
  await expect(ch1.getByLabel("0 z 5 gwiazdek")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("ek.")))).toEqual([]);
});
