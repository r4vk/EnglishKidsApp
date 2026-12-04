import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

// Runs in dev and CI with the mock AI worker: pictures and recordings come from seed-assets, no network.
const number = 800 + Math.floor(Math.random() * 99);

async function removeChapter(request: APIRequestContext, baseURL: string) {
  const list = (await (await request.get("/api/admin/chapters")).json()) as { id: number; number: number }[];
  const mine = list.find((c) => c.number === number);
  if (mine) await request.delete(`/api/admin/chapters/${mine.id}`, { headers: { Origin: new URL(baseURL).origin } });
}

test.afterAll(async ({ request, baseURL }) => removeChapter(request, baseURL as string));

async function addWord(page: Page, text: string) {
  await page.getByLabel("Słówko", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Dodaj słówko" }).click();
  const row = page.locator("li", { has: page.locator("strong", { hasText: new RegExp(`^${text}$`) }) });
  await expect(row.getByText("do zatwierdzenia")).toBeVisible({ timeout: 20_000 });
  return row;
}

test("the AI worker prepares words for the admin to approve", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByText(/AI: wydano 0,00 z .* USD w tym miesiącu \(atrapa, bez OpenAI\)/)).toBeVisible();
  await page.getByLabel("Numer").fill(String(number));
  await page.getByLabel("Tytuł").fill("E2E AI");
  await page.getByRole("button", { name: "Dodaj rozdział" }).click();
  await expect(page.getByRole("heading", { name: `Rozdział ${number} · E2E AI` })).toBeVisible();

  // A word the search finds: its picture is the best-scored candidate.
  const apple = await addWord(page, "apple");
  await expect(apple.getByRole("button", { name: /^Propozycja 1, ocena 9/ })).toBeVisible();
  await expect(apple.getByRole("button", { name: "Odsłuchaj" })).toBeVisible();
  await apple.getByRole("button", { name: "Zatwierdź" }).click();
  await expect(apple.getByText("zatwierdzone")).toBeVisible();

  // A word the search does not find: two AI pictures instead.
  const kiwi = await addWord(page, "kiwi");
  await expect(kiwi.getByRole("button", { name: /Wygenerowany przez AI/ })).toHaveCount(2);
});
