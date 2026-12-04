import { fileURLToPath } from "node:url";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { openChapter, start } from "./helpers.js";

// Runs in dev (no Cloudflare Access), desktop only. Uses the seed's own pictures and recordings.
const seed = (name: string) => fileURLToPath(new URL(`../../server/seed-assets/${name}`, import.meta.url));

const number = 900 + Math.floor(Math.random() * 99);

async function removeChapter(request: APIRequestContext, baseURL: string) {
  const list = (await (await request.get("/api/admin/chapters")).json()) as { id: number; number: number }[];
  const mine = list.find((c) => c.number === number);
  if (mine) await request.delete(`/api/admin/chapters/${mine.id}`, { headers: { Origin: new URL(baseURL).origin } });
}

test.afterAll(async ({ request, baseURL }) => removeChapter(request, baseURL as string));

test("admin creates a chapter that a child can open", async ({ page, context }) => {
  await page.goto("/admin");
  await expect(page.getByText(/DEV/)).toBeVisible();
  await page.getByLabel("Numer").fill(String(number));
  await page.getByLabel("Tytuł").fill("E2E Fruit");
  await page.getByRole("button", { name: "Dodaj rozdział" }).click();
  await expect(page.getByRole("heading", { name: `Rozdział ${number} · E2E Fruit` })).toBeVisible();

  for (const [text, file] of [
    ["pear", "orange"],
    ["plum", "banana"],
  ] as const) {
    await page.getByLabel("Słówko", { exact: true }).fill(text);
    await page.getByRole("button", { name: "Dodaj słówko" }).click();
    const row = page.locator("li", { has: page.locator("strong", { hasText: new RegExp(`^${text}$`) }) });
    // The AI worker (mock in dev and CI) prepares a picture and a recording first; the admin replaces both.
    await expect(row.getByText("do zatwierdzenia")).toBeVisible({ timeout: 20_000 });
    const generated = (await row.locator(".admin-thumb").getAttribute("src")) ?? "";
    await row.getByLabel("Wgraj obrazek").setInputFiles(seed(`${file}.svg`));
    await expect(row.locator(".admin-thumb")).not.toHaveAttribute("src", generated);
    await row.getByLabel("Wgraj nagranie (MP3)").setInputFiles(seed(`${file}.mp3`));
    await expect(row.getByText("do zatwierdzenia")).toBeVisible();
    await row.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(row.getByText("zatwierdzone")).toBeVisible();
  }
  await page.getByRole("button", { name: "Opublikuj" }).click();
  await expect(page.getByText("opublikowany")).toBeVisible();

  const child = await context.newPage();
  await start(child);
  await openChapter(child, number);
  await expect(child.locator('[data-testid="exercise-card"]').first()).toBeVisible();
});

test("admin navigation is not taken over by the service worker", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Playwright supports service workers only in Chromium");
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload(); // the child's service worker now controls this origin
  const res = await page.goto("/admin");
  expect(res?.fromServiceWorker()).toBe(false);
  await expect(page.getByRole("heading", { name: "Rozdziały" })).toBeVisible();
});
