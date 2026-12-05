import type { AdminWord } from "@ek/shared";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ChapterPage } from "../src/admin/ChapterPage.js";
import { detail, fakeApi, summary, word } from "./admin-fakes.js";

afterEach(() => vi.restoreAllMocks());

const complete = (over: Partial<AdminWord> = {}) =>
  word({
    imageUrl: "/media/a.webp",
    audioUrl: "/media/a.mp3",
    image: { source: "openverse", license: "CC BY 4.0", author: "Ala", sourceUrl: "https://example.org/a" },
    status: "needs_review",
    ...over,
  });

function setup(words: AdminWord[], over: Parameters<typeof fakeApi>[0] = {}) {
  const api = fakeApi({ chapter: vi.fn(async () => detail(words)), ...over });
  const view = render(<ChapterPage api={api} chapterId={1} onBack={() => {}} />);
  return { api, view };
}
/** The word's line in the list; its group is opened first if folded, as the admin would. */
const row = async (text: string) => {
  const name = await screen.findByText(text, { selector: "strong" });
  const group = name.closest("details");
  if (group && !group.open) await userEvent.click(group.querySelector("summary") as HTMLElement);
  return name.closest("li") as HTMLElement;
};
const toggle = (li: HTMLElement) => within(li).getByRole("button", { name: /^Szczegóły słówka/ });
const details = (li: HTMLElement) => li.querySelector(".admin-word-details");

describe("compact word list", () => {
  test("a word is one line; tapping it expands details; tapping another collapses the first", async () => {
    setup([word({ id: 1, text: "cat", textPl: "kot" }), word({ id: 2, text: "dog", textPl: "pies" })]);
    const cat = await row("cat");
    const dog = await row("dog");
    expect(within(cat).getByText("kot")).toBeInTheDocument();
    expect(details(cat)).toBeNull();
    await userEvent.click(toggle(cat));
    expect(toggle(cat)).toHaveAttribute("aria-expanded", "true");
    expect(details(cat)).not.toBeNull();
    await userEvent.click(toggle(dog));
    expect(details(cat)).toBeNull();
    expect(details(dog)).not.toBeNull();
  });

  test("approved words are collapsed in a group with a count", async () => {
    setup([complete({ id: 1, text: "cat", status: "approved" }), complete({ id: 2, text: "dog", status: "approved" })]);
    const group = (await screen.findByText("Zatwierdzone (2)")).closest("details") as HTMLDetailsElement;
    expect(group.open).toBe(false);
    await userEvent.click(screen.getByText("Zatwierdzone (2)"));
    expect(group.open).toBe(true);
  });

  test("picture details live in the ⓘ bubble", async () => {
    setup([complete({ id: 1, text: "cat" })]);
    const cat = await row("cat");
    expect(within(cat).queryByText("CC BY 4.0")).not.toBeInTheDocument();
    await userEvent.click(within(cat).getByRole("button", { name: "O obrazku" }));
    expect(within(cat).getByRole("dialog")).toHaveTextContent("CC BY 4.0");
    expect(within(cat).getByRole("dialog")).toHaveTextContent("Ala");
  });

  test('licence fields are hidden until "Licencja (opcjonalnie)" is opened', async () => {
    const { api } = setup([word({ id: 7, text: "cat" })]);
    const cat = await row("cat");
    await userEvent.click(toggle(cat));
    const licence = within(cat).getByText("Licencja (opcjonalnie)").closest("details") as HTMLDetailsElement;
    expect(licence.open).toBe(false);
    await userEvent.click(within(cat).getByText("Licencja (opcjonalnie)"));
    await userEvent.type(within(cat).getByLabelText("Licencja"), "CC0");
    const png = new File(["png"], "cat.png", { type: "image/png" });
    await userEvent.upload(within(cat).getByLabelText("Wgraj obrazek"), png);
    expect(api.uploadImage).toHaveBeenCalledWith(7, png, { license: "CC0", author: "", sourceUrl: "" });
  });

  test("the ⋯ menu holds cover, move and delete; delete still asks for confirmation", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { api } = setup([complete({ id: 1, text: "cat" }), complete({ id: 2, text: "dog" })]);
    const dog = await row("dog");
    expect(within(dog).queryByRole("button", { name: "Usuń" })).not.toBeInTheDocument();
    const menu = () => within(dog).getByRole("button", { name: "Więcej" });
    await userEvent.click(menu());
    expect(within(dog).getByRole("menuitem", { name: "Przesuń niżej" })).toBeDisabled();
    await userEvent.click(within(dog).getByRole("menuitem", { name: "Ustaw jako okładkę" }));
    expect(api.updateChapter).toHaveBeenCalledWith(1, { coverWordId: 2 });
    await userEvent.click(menu());
    await userEvent.click(within(dog).getByRole("menuitem", { name: "Przesuń wyżej" }));
    expect(api.moveWord).toHaveBeenCalledWith(2, "up");
    await userEvent.click(menu());
    await userEvent.click(within(dog).getByRole("menuitem", { name: "Usuń" }));
    expect(api.deleteWord).not.toHaveBeenCalled();
    await userEvent.click(menu());
    await userEvent.click(within(dog).getByRole("menuitem", { name: "Usuń" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("„dog”"));
    expect(api.deleteWord).toHaveBeenCalledWith(2);
  });

  test("⋯ → Przenieś do rozdziału moves the word to the chosen chapter and says where it went", async () => {
    let words = [complete({ id: 1, text: "cat" }), complete({ id: 2, text: "pencil case", textPl: "piórnik" })];
    const { api } = setup([], {
      chapter: vi.fn(async () => detail(words)),
      chapters: vi.fn(async () => [
        summary({ id: 1, number: 1, title: "Zwierzęta" }),
        summary({ id: 2, number: 2, title: "Szkoła" }),
        summary({ id: 3, number: 3, title: "Kolory" }),
      ]),
      moveWordToChapter: vi.fn(async () => {
        words = words.filter((w) => w.id !== 2);
        return detail(words);
      }),
    });
    const pencil = await row("pencil case");
    await userEvent.click(within(pencil).getByRole("button", { name: "Więcej" }));
    await userEvent.click(within(pencil).getByRole("menuitem", { name: "Przenieś do rozdziału…" }));
    const target = within(pencil).getByLabelText("Przenieś do rozdziału");
    // The chapter the word is already in is not offered.
    expect(within(target).queryByRole("option", { name: "1. Zwierzęta" })).not.toBeInTheDocument();
    expect(within(pencil).getByRole("button", { name: "Przenieś" })).toBeDisabled();
    await userEvent.selectOptions(target, "2. Szkoła");
    await userEvent.click(within(pencil).getByRole("button", { name: "Przenieś" }));
    expect(api.moveWordToChapter).toHaveBeenCalledWith(2, 2);
    expect(await screen.findByRole("status")).toHaveTextContent("„pencil case” jest teraz w rozdziale 2. Szkoła.");
    expect(screen.queryByText("pencil case", { selector: "strong" })).not.toBeInTheDocument();
  });

  test("moving can be cancelled", async () => {
    const { api } = setup([complete({ id: 1, text: "cat" }), complete({ id: 2, text: "dog" })], {
      chapters: vi.fn(async () => [summary({ id: 1, number: 1 }), summary({ id: 2, number: 2, title: "B" })]),
    });
    const dog = await row("dog");
    await userEvent.click(within(dog).getByRole("button", { name: "Więcej" }));
    await userEvent.click(within(dog).getByRole("menuitem", { name: "Przenieś do rozdziału…" }));
    await userEvent.click(within(dog).getByRole("button", { name: "Anuluj" }));
    expect(within(dog).queryByLabelText("Przenieś do rozdziału")).not.toBeInTheDocument();
    expect(api.moveWordToChapter).not.toHaveBeenCalled();
  });

  test("editing Polish only sends textPl and does not ask about losing approval", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const { api } = setup([complete({ id: 4, text: "cat", textPl: "kot", status: "approved" })]);
    const cat = await row("cat");
    await userEvent.click(toggle(cat));
    const pl = within(cat).getByLabelText("Polski");
    await userEvent.clear(pl);
    await userEvent.type(pl, "kotek");
    await userEvent.click(within(cat).getByRole("button", { name: "Zapisz zmiany" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(api.updateWord).toHaveBeenCalledWith(4, { textPl: "kotek" });
  });

  test('a word without English shows "tłumaczę…" while translate runs', async () => {
    setup([
      word({
        id: 3,
        text: null,
        textPl: "nożyczki",
        status: "processing",
        jobs: [{ type: "translate", status: "running", error: null }],
      }),
    ]);
    const em = await screen.findByText("tłumaczę…", { selector: "em" });
    expect(within(em.closest("li") as HTMLElement).getByText("nożyczki")).toBeInTheDocument();
  });

  test("expanded details and open groups survive a refresh", async () => {
    const words = [complete({ id: 1, text: "cat", status: "approved" }), word({ id: 2, text: "dog" })];
    const chapter = vi.fn(async () => detail(words.map((w) => ({ ...w }))));
    const { api } = setup(words, { chapter });
    await userEvent.click(await screen.findByText("Zatwierdzone (1)"));
    await userEvent.click(toggle(await row("dog")));
    // Another action reloads the chapter (new objects, same words).
    await userEvent.click(within(await row("dog")).getByRole("button", { name: "Szukaj obrazków ponownie" }));
    expect(api.chapter).toHaveBeenCalledTimes(2);
    expect(((await screen.findByText("Zatwierdzone (1)")).closest("details") as HTMLDetailsElement).open).toBe(true);
    expect(details(await row("dog"))).not.toBeNull();
  });

  test("an open word that becomes ready keeps its place, details and unsaved typing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const busy = word({
      id: 1,
      text: "cat",
      textPl: "kot",
      status: "processing",
      jobs: [{ type: "find_images", status: "running", error: null }],
    });
    const chapter = vi
      .fn()
      .mockResolvedValueOnce(detail([busy]))
      .mockResolvedValue(detail([complete({ id: 1, text: "cat", textPl: "kot" })]));
    setup([], { chapter });
    const cat = await row("cat");
    await userEvent.click(toggle(cat));
    await userEvent.type(within(cat).getByLabelText("Polski"), "ek");
    await act(() => vi.advanceTimersByTimeAsync(3000)); // the poll brings the finished word
    expect(chapter).toHaveBeenCalledTimes(2);
    const again = (await screen.findByText("cat", { selector: "strong" })).closest("li") as HTMLElement;
    expect(within(again).getByText("do zatwierdzenia")).toBeInTheDocument();
    expect(within(again).getByLabelText("Polski")).toHaveValue("kotek");
    expect(again.closest("details")?.querySelector("summary")).toHaveTextContent("W toku i błędy");
    vi.useRealTimers();
  });
});
