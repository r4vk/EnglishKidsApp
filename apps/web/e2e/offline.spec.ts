import { expect, test } from "@playwright/test";
import { finishChoice, openChapter, openExercise, start } from "./helpers.js";

test("after the first visit the app works offline", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Playwright supports service workers only in Chromium");

  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload(); // now the page is controlled by the service worker
  await start(page);
  await openChapter(page, 1);
  // the chapter's pictures and pronunciations end up in Cache Storage
  await expect
    .poll(() => page.evaluate(async () => (await (await caches.open("ek-media")).keys()).length))
    .toBeGreaterThanOrEqual(8);

  await context.setOffline(true);
  await page.reload();
  await start(page);
  await openChapter(page, 1);
  await openExercise(page, "snd-img");
  const images = page.locator("[data-option] img");
  await expect(images.first()).toBeVisible();
  for (const img of await images.all()) {
    await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  await finishChoice(page);
});
