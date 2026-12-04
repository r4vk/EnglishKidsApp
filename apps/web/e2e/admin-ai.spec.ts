import { type APIRequestContext, expect, test } from "@playwright/test";
import { addWords, newChapter, reviewCard } from "./admin-helpers.js";

// Runs in dev and CI with the mock AI worker: pictures and recordings come from seed-assets, no network.
const number = 800 + Math.floor(Math.random() * 99);

async function removeChapter(request: APIRequestContext, baseURL: string) {
  const list = (await (await request.get("/api/admin/chapters")).json()) as { id: number; number: number }[];
  const mine = list.find((c) => c.number === number);
  if (mine) await request.delete(`/api/admin/chapters/${mine.id}`, { headers: { Origin: new URL(baseURL).origin } });
}

test.afterAll(async ({ request, baseURL }) => removeChapter(request, baseURL as string));

test("the AI worker prepares words for the admin to approve", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByText(/AI: wydano 0,00 z .* USD w tym miesiącu \(atrapa, bez OpenAI\)/)).toBeVisible();
  await newChapter(page, number, "E2E AI");
  await addWords(page, [["", "apple"]]);

  // A word the search finds: its picture is the best-scored candidate.
  const card = reviewCard(page);
  await expect(card.getByRole("heading", { level: 3, name: "apple" })).toBeVisible({ timeout: 30_000 });
  await expect(card.getByRole("button", { name: "Odsłuchaj" })).toBeVisible();
  await card.getByRole("button", { name: "Popraw" }).click();
  await expect(card.getByRole("button", { name: /^Propozycja 1, ocena 9/ })).toBeVisible();
  await card.getByRole("button", { name: "Zatwierdź" }).click();
  await expect(page.getByText("Wszystko sprawdzone")).toBeVisible();

  // A word the search does not find: two AI pictures instead.
  await addWords(page, [["", "kiwi"]]);
  await expect(card.getByRole("heading", { level: 3, name: "kiwi" })).toBeVisible({ timeout: 30_000 });
  await card.getByRole("button", { name: "Popraw" }).click();
  await expect(card.getByRole("button", { name: /wygenerowana przez AI/ })).toHaveCount(2);
});
