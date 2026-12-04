import { expect, type Page } from "@playwright/test";

/** Creates a chapter from the chapter list and waits for its page. */
export async function newChapter(page: Page, number: number, title: string) {
  await page.goto("/admin");
  // The form suggests the next number once the list has loaded; typing before that would mix with it.
  await expect(page.getByLabel("Numer")).not.toHaveValue("");
  await page.getByLabel("Numer").fill(String(number));
  await page.getByLabel("Tytuł").fill(title);
  await page.getByRole("button", { name: "Dodaj rozdział" }).click();
  await expect(page.getByRole("heading", { name: `Rozdział ${number} · ${title}` })).toBeVisible();
}

/** Types [Polish, English] pairs into the word table (either may be empty) and saves them as one list. */
export async function addWords(page: Page, rows: [string, string][]) {
  const more = page.getByRole("button", { name: "+ Dodaj słówka" });
  if (await more.isVisible()) await more.click();
  for (const [i, [pl, en]] of rows.entries()) {
    const pol = page.getByRole("textbox", { name: `polski, wiersz ${i + 1}` });
    if (!(await pol.isVisible())) await page.getByRole("textbox", { name: `polski, wiersz ${i}` }).press("Enter");
    if (pl) await pol.fill(pl);
    if (en) await page.getByRole("textbox", { name: `angielski, wiersz ${i + 1}` }).fill(en);
  }
  await page.getByRole("button", { name: `Zapisz listę (${rows.length})` }).click();
}

/** The review card, showing one word at a time. */
export const reviewCard = (page: Page) => page.getByRole("region", { name: /^Do sprawdzenia:/ });
