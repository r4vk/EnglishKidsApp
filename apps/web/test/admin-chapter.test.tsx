import type { AdminWord } from "@ek/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AdminApiError } from "../src/admin/api.js";
import { ChapterPage } from "../src/admin/ChapterPage.js";
import { detail, fakeApi, word } from "./admin-fakes.js";

const openverse = { source: "openverse" as const, license: "CC0", author: null, sourceUrl: null };

afterEach(() => vi.restoreAllMocks());

const complete = (over: Partial<AdminWord> = {}) =>
  word({ imageUrl: "/media/a.webp", audioUrl: "/media/a.mp3", status: "needs_review", ...over });

function setup(words: AdminWord[], over: Parameters<typeof fakeApi>[0] = {}, coverWordId: number | null = null) {
  const api = fakeApi({ chapter: vi.fn(async () => detail(words, { coverWordId })), ...over });
  const onBack = vi.fn();
  render(<ChapterPage api={api} chapterId={1} onBack={onBack} />);
  return { api, onBack };
}
/** The word's line in the list; its group is opened first if folded, as the admin would. */
const row = async (text: string) => {
  const name = await screen.findByText(text, { selector: "strong" });
  const group = name.closest("details");
  if (group && !group.open) await userEvent.click(group.querySelector("summary") as HTMLElement);
  return name.closest("li") as HTMLElement;
};
/** The word's line, with its details open. */
const open = async (text: string) => {
  const r = await row(text);
  await userEvent.click(within(r).getByRole("button", { name: `Szczegóły słówka ${text}` }));
  return r;
};
/** Picks an item from the word's ⋯ menu. */
const menuItem = async (text: string, item: string) => {
  const r = await row(text);
  await userEvent.click(within(r).getByRole("button", { name: "Więcej" }));
  await userEvent.click(within(r).getByRole("menuitem", { name: item }));
};

describe("chapter page", () => {
  test("adds words with the table in an empty chapter", async () => {
    const { api } = setup([]);
    await screen.findByRole("heading", { name: /Animals/ });
    await userEvent.type(screen.getByRole("textbox", { name: "polski, wiersz 1" }), "nietoperz");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz listę (1)" }));
    expect(api.addWords).toHaveBeenCalledWith(1, [{ pl: "nietoperz" }]);
    expect(api.chapter).toHaveBeenCalledTimes(2); // reloaded from the server
  });

  test("in a chapter with words the table is folded", async () => {
    setup([word({ id: 1, text: "cat" })]);
    expect(await screen.findByRole("button", { name: "+ Dodaj słówka" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "polski, wiersz 1" })).not.toBeInTheDocument();
  });

  test("shows what a word is missing", async () => {
    setup([
      word({ id: 1, text: "a" }),
      word({ id: 2, text: "b", imageUrl: "/media/b.webp" }),
      word({ id: 3, text: "c", audioUrl: "/media/c.mp3" }),
      complete({ id: 4, text: "d" }),
      complete({ id: 5, text: "e", status: "approved" }),
    ]);
    expect(within(await row("a")).getByText("brak obrazka i nagrania")).toBeInTheDocument();
    expect(within(await row("b")).getByText("brak nagrania")).toBeInTheDocument();
    expect(within(await row("c")).getByText("brak obrazka")).toBeInTheDocument();
    expect(within(await row("d")).getByText("do zatwierdzenia")).toBeInTheDocument();
    expect(within(await row("e")).getByText("zatwierdzone")).toBeInTheDocument();
  });

  test("uploads a picture with licence fields and an mp3", async () => {
    const { api } = setup([word({ id: 7, text: "cat" })]);
    const r = await open("cat");
    await userEvent.click(within(r).getByText("Licencja (opcjonalnie)"));
    await userEvent.type(within(r).getByLabelText("Licencja"), "CC BY 4.0");
    await userEvent.type(within(r).getByLabelText("Autor"), "Ala");
    const png = new File(["png"], "cat.png", { type: "image/png" });
    await userEvent.upload(within(r).getByLabelText("Wgraj obrazek"), png);
    expect(api.uploadImage).toHaveBeenCalledWith(7, png, { license: "CC BY 4.0", author: "Ala", sourceUrl: "" });
    const mp3 = new File(["mp3"], "cat.mp3", { type: "audio/mpeg" });
    await userEvent.upload(within(r).getByLabelText("Wgraj nagranie (MP3)"), mp3);
    expect(api.uploadAudio).toHaveBeenCalledWith(7, mp3);
  });

  test("shows the stored licence of the picture in its ⓘ bubble", async () => {
    setup([
      complete({
        id: 1,
        text: "a",
        image: { source: "openverse", license: "CC BY 4.0", author: "Ala", sourceUrl: null },
      }),
      complete({ id: 2, text: "b", image: { source: "upload", license: null, author: null, sourceUrl: null } }),
    ]);
    const info = async (text: string) => {
      const r = await row(text);
      await userEvent.click(within(r).getByRole("button", { name: "O obrazku" }));
      return within(r).getByRole("dialog");
    };
    expect(await info("a")).toHaveTextContent("CC BY 4.0");
    expect(await info("b")).toHaveTextContent("nie trafi do „Autorów ilustracji”");
  });

  test("shows an upload error in Polish", async () => {
    setup([word({ id: 7, text: "cat" })], {
      uploadImage: vi.fn(async () => Promise.reject(new AdminApiError(415, "unsupported_media"))),
    });
    const r = await open("cat");
    await userEvent.upload(within(r).getByLabelText("Wgraj obrazek"), new File(["x"], "x.png", { type: "image/png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tego pliku nie da się użyć");
  });

  test("plays the recording", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    setup([complete({ text: "cat" })]);
    await userEvent.click(within(await row("cat")).getByRole("button", { name: "Odsłuchaj" }));
    expect(play).toHaveBeenCalled();
    expect((play.mock.contexts[0] as HTMLAudioElement).src).toContain("/media/a.mp3");
  });

  test("approve is enabled only for a complete word", async () => {
    const { api } = setup([word({ id: 1, text: "a", imageUrl: "/media/a.webp" }), complete({ id: 2, text: "b" })]);
    expect(within(await open("a")).getByRole("button", { name: "Zatwierdź" })).toBeDisabled();
    await userEvent.click(within(await open("b")).getByRole("button", { name: "Zatwierdź" }));
    expect(api.approveWord).toHaveBeenCalledWith(2);
  });

  test("picks a candidate", async () => {
    const candidates = [
      { id: 31, imageUrl: "/media/c1.webp", score: 9, reason: "wyraźny kot", ...openverse },
      { id: 32, imageUrl: "/media/c2.webp", score: 6, reason: null, ...openverse },
    ];
    const { api } = setup([word({ id: 3, text: "cat", candidates })]);
    await userEvent.click(within(await open("cat")).getByRole("button", { name: /Propozycja 2/ }));
    expect(api.selectCandidate).toHaveBeenCalledWith(3, 32);
  });

  test("an AI picture is named as such, not by a score", async () => {
    const candidates = [
      { id: 41, imageUrl: "/media/g1.webp", score: 0, reason: null, ...openverse, source: "generated" as const },
    ];
    setup([word({ id: 3, text: "kiwi", candidates })]);
    const r = await open("kiwi");
    expect(within(r).getByRole("button", { name: "Propozycja 1, wygenerowana przez AI" })).toBeInTheDocument();
  });

  test("sets the cover", async () => {
    const { api } = setup([complete({ id: 1, text: "a" }), complete({ id: 2, text: "b" })], {}, null);
    expect(within(await row("a")).getByText("okładka")).toBeInTheDocument(); // first picture by default
    await menuItem("b", "Ustaw jako okładkę");
    expect(api.updateChapter).toHaveBeenCalledWith(1, { coverWordId: 2 });
  });

  test("edits the English after a warning", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { api } = setup([complete({ id: 4, text: "cat", status: "approved" })]);
    await userEvent.click(await screen.findByText("Zatwierdzone (1)"));
    const r = await open("cat");
    const input = within(r).getByLabelText("Angielski");
    await userEvent.clear(input);
    await userEvent.type(input, "kitten");
    await userEvent.click(within(r).getByRole("button", { name: "Zapisz zmiany" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("nagranie zostanie usunięte"));
    expect(api.updateWord).not.toHaveBeenCalled();
    await userEvent.click(within(r).getByRole("button", { name: "Zapisz zmiany" }));
    expect(api.updateWord).toHaveBeenCalledWith(4, { text: "kitten" });
  });

  test("changing only the hint needs no warning", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const { api } = setup([complete({ id: 4, text: "bat", status: "approved" })]);
    await userEvent.click(await screen.findByText("Zatwierdzone (1)"));
    const r = await open("bat");
    await userEvent.type(within(r).getByLabelText("Podpowiedź dla AI (opcjonalnie)"), "zwierzę");
    await userEvent.click(within(r).getByRole("button", { name: "Zapisz zmiany" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(api.updateWord).toHaveBeenCalledWith(4, { aiHint: "zwierzę" });
  });

  test("moves and deletes a word", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { api } = setup([word({ id: 1, text: "a" }), word({ id: 2, text: "b" })]);
    await userEvent.click(within(await row("a")).getByRole("button", { name: "Więcej" }));
    expect(within(await row("a")).getByRole("menuitem", { name: "Przesuń wyżej" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(await row("b")).getByRole("button", { name: "Więcej" }));
    expect(within(await row("b")).getByRole("menuitem", { name: "Przesuń niżej" })).toBeDisabled();
    await userEvent.click(within(await row("b")).getByRole("menuitem", { name: "Przesuń wyżej" }));
    expect(api.moveWord).toHaveBeenCalledWith(2, "up");
    await menuItem("a", "Usuń");
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("„a”"));
    expect(api.deleteWord).toHaveBeenCalledWith(1);
  });

  // A typo in a title children see must not force deleting the chapter with all its words.
  test("renames a chapter", async () => {
    const { api } = setup([]);
    await userEvent.click(await screen.findByRole("button", { name: "Zmień nazwę rozdziału" }));
    const number = screen.getByLabelText("Numer");
    expect(number).toHaveValue(1);
    await userEvent.clear(number);
    await userEvent.type(number, "7");
    const title = screen.getByLabelText("Tytuł");
    await userEvent.clear(title);
    await userEvent.type(title, "Zwierzęta");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz nazwę" }));
    expect(api.updateChapter).toHaveBeenCalledWith(1, { number: 7, title: "Zwierzęta" });
    expect(api.chapter).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText("Tytuł")).not.toBeInTheDocument();
  });

  test("keeps the rename form open when the number is taken", async () => {
    setup([], { updateChapter: vi.fn(async () => Promise.reject(new AdminApiError(409, "number_taken"))) });
    await userEvent.click(await screen.findByRole("button", { name: "Zmień nazwę rozdziału" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz nazwę" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Rozdział o tym numerze już istnieje.");
    expect(screen.getByLabelText("Tytuł")).toBeInTheDocument();
  });

  test("warns on the chapter screen too", async () => {
    const api = fakeApi({
      chapter: vi.fn(async () => detail([complete({ status: "approved" })], { status: "published", visibleCount: 1 })),
    });
    render(<ChapterPage api={api} chapterId={1} onBack={() => {}} />);
    expect(
      await screen.findByText("Dzieci go nie widzą: potrzeba co najmniej 2 zatwierdzonych słówek."),
    ).toBeInTheDocument();
  });

  test("goes back to the list", async () => {
    const { onBack } = setup([]);
    await userEvent.click(await screen.findByRole("button", { name: "← Rozdziały" }));
    expect(onBack).toHaveBeenCalled();
  });
});
