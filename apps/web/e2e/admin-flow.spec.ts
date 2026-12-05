import { fileURLToPath } from "node:url";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { addWords, newChapter, reviewCard } from "./admin-helpers.js";
import { openChapter, start } from "./helpers.js";

// Runs in dev (no Cloudflare Access), desktop only, with the mock AI worker. Uploads use the seed's own files.
const seed = (name: string) => fileURLToPath(new URL(`../../server/seed-assets/${name}`, import.meta.url));

const number = 900 + Math.floor(Math.random() * 99);
// The move test's two chapters (numbers go up to 999).
const target = 700 + Math.floor(Math.random() * 99);
const wrong = target + 100;

async function removeChapters(request: APIRequestContext, baseURL: string) {
  const list = (await (await request.get("/api/admin/chapters")).json()) as { id: number; number: number }[];
  for (const c of list.filter((c) => [number, target, wrong].includes(c.number)))
    await request.delete(`/api/admin/chapters/${c.id}`, { headers: { Origin: new URL(baseURL).origin } });
}

test.afterAll(async ({ request, baseURL }) => removeChapters(request, baseURL as string));

test("admin adds words by table, reviews them one by one and publishes", async ({ page, context, request }) => {
  await newChapter(page, number, "E2E Mix");
  await expect(page.getByText(/DEV/)).toBeVisible();
  // Two words in Polish, one in English: the mock AI translates them and prepares pictures and recordings.
  await addWords(page, [
    ["kot", ""],
    ["pies", ""],
    ["", "apple"],
  ]);

  const polish: Record<string, string> = { cat: "kot", dog: "pies", apple: "jabłko" };
  const card = reviewCard(page);
  const approved: string[] = [];
  while (approved.length < 3) {
    const heading = card.getByRole("heading", { level: 3 });
    await expect(heading).toBeVisible({ timeout: 30_000 });
    const english = (await heading.textContent()) ?? "";
    expect(Object.keys(polish)).toContain(english);
    expect(approved).not.toContain(english);
    await expect(card.getByText(polish[english] as string, { exact: true })).toBeVisible();
    if (english === "dog") {
      // The admin fixes one word: own picture and recording, from the card's details.
      await card.getByRole("button", { name: "Popraw" }).click();
      const picture = card.locator(".admin-review-img");
      const generated = (await picture.getAttribute("src")) ?? "";
      await card.getByLabel("Wgraj obrazek").setInputFiles(seed("orange.svg"));
      await expect(picture).not.toHaveAttribute("src", generated);
      await card.getByLabel("Wgraj nagranie (MP3)").setInputFiles(seed("orange.mp3"));
      await expect(card.getByRole("button", { name: "Zatwierdź" })).toBeEnabled();
    }
    await card.getByRole("button", { name: "Zatwierdź" }).click();
    approved.push(english);
    await expect(card.getByRole("heading", { level: 3, name: english, exact: true })).toHaveCount(0);
  }

  await expect(page.getByText("Wszystko sprawdzone")).toBeVisible();
  await page.getByRole("button", { name: "Opublikuj rozdział" }).click();
  await expect(page.getByText("opublikowany")).toBeVisible();

  // The child sees the chapter, and nothing Polish reaches the child's side.
  const content = await (await request.get("/api/content")).text();
  for (const pl of ["kot", "pies", "jabłko", "textPl"]) expect(content).not.toContain(`"${pl}`);
  const child = await context.newPage();
  await start(child);
  await openChapter(child, number);
  await expect(child.locator('[data-testid="exercise-card"]').first()).toBeVisible();
  await expect(child.locator("body")).not.toContainText(/\bkot\b|\bpies\b|jabłko/);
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

test("a word added to the wrong chapter moves to another one", async ({ page, request }) => {
  await newChapter(page, target, "E2E Cel");
  await newChapter(page, wrong, "E2E Pomyłka");
  await addWords(page, [["", "ruler"]]);
  const row = page.getByRole("listitem").filter({ has: page.getByText("ruler", { exact: true }) });
  // The word may sit in a folded group while the mock AI works on it.
  const group = page.locator("details", { has: row });
  if ((await group.getAttribute("open")) === null) await group.locator("summary").click();
  await row.getByRole("button", { name: "Więcej" }).click();
  await row.getByRole("menuitem", { name: "Przenieś do rozdziału…" }).click();
  await row.getByLabel("Przenieś do rozdziału").selectOption({ label: `${target}. E2E Cel` });
  await row.getByRole("button", { name: "Przenieś" }).click();
  await expect(page.getByRole("status").filter({ hasText: "jest teraz" })).toHaveText(
    `„ruler” jest teraz w rozdziale ${target}. E2E Cel.`,
  );
  await expect(page.getByText("ruler", { exact: true })).toHaveCount(0);

  const list = (await (await request.get("/api/admin/chapters")).json()) as { id: number; number: number }[];
  const dest = list.find((c) => c.number === target);
  const detail = await (await request.get(`/api/admin/chapters/${dest?.id}`)).json();
  expect(detail.words.map((w: { text: string }) => w.text)).toEqual(["ruler"]);
});
