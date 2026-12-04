import { expect, test } from "@playwright/test";
import { answerWrong, connectAll, finishChoice, finishYesNo, openChapter, openExercise, start } from "./helpers.js";

test("child completes a choice module with one mistake and earns a star", async ({ page }) => {
  await start(page);
  await openChapter(page, 1);
  await openExercise(page, "snd-img");
  await answerWrong(page);
  await expect(page.locator(".oops")).toHaveCount(1);
  await finishChoice(page);

  await page.getByRole("button", { name: "Ćwiczenia" }).click();
  await expect(page.locator('[data-kind="snd-img"]')).toHaveAttribute("data-done", "true");
  await page.getByRole("button", { name: "Wstecz" }).click();
  await expect(page.getByRole("button", { name: "Rozdział 1" }).getByLabel("1 z 5 gwiazdek")).toBeVisible();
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
