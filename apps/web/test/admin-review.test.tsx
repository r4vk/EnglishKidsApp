import type { AdminWord } from "@ek/shared";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ChapterPage } from "../src/admin/ChapterPage.js";
import { detail, fakeApi, word } from "./admin-fakes.js";

let play: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

const ready = (id: number, text: string, textPl: string | null = null, over: Partial<AdminWord> = {}) =>
  word({
    id,
    text,
    textPl,
    status: "needs_review",
    imageUrl: `/media/${text}.webp`,
    audioUrl: `/media/${text}.mp3`,
    ...over,
  });

/** A tiny server: approving a word changes what the next load returns. */
function server(start: AdminWord[], status: "draft" | "published" = "draft") {
  let words = start;
  const load = () =>
    detail(words, {
      status,
      visibleCount: words.filter((w) => w.status === "approved").length,
    });
  const api = fakeApi({
    chapter: vi.fn(async () => load()),
    searchImages: vi.fn(async (id: number) => {
      words = words.map((w) =>
        w.id === id
          ? {
              ...w,
              status: "processing" as const,
              jobs: [{ type: "find_images" as const, status: "running" as const, error: null }],
            }
          : w,
      );
      return words.find((w) => w.id === id) as AdminWord;
    }),
    approveWord: vi.fn(async (id: number) => {
      words = words.map((w) => (w.id === id ? { ...w, status: "approved" as const } : w));
      return words.find((w) => w.id === id) as AdminWord;
    }),
  });
  render(<ChapterPage api={api} chapterId={1} onBack={() => {}} />);
  return {
    api,
    set: (next: AdminWord[]) => {
      words = next;
    },
  };
}
const card = async () => (await screen.findByRole("region", { name: /Do sprawdzenia/ })) as HTMLElement;
const shown = async () => within(await card()).getByRole("heading", { level: 3 }).textContent;

describe("one-by-one review", () => {
  test("shows one word at a time with picture, English, Polish and position", async () => {
    server([ready(1, "cat", "kot"), ready(2, "dog", "pies")]);
    const c = await card();
    expect(within(c).getByText("Do sprawdzenia: 1 z 2")).toBeInTheDocument();
    expect(within(c).getByRole("heading", { level: 3 })).toHaveTextContent("cat");
    expect(within(c).getByText("kot")).toBeInTheDocument();
    expect(within(c).getByRole("img", { name: "cat" })).toHaveAttribute("src", "/media/cat.webp");
    expect(within(c).queryByText("dog")).not.toBeInTheDocument();
  });

  test("Zatwierdź approves the word and shows the next one", async () => {
    const { api } = server([ready(1, "cat"), ready(2, "dog")]);
    await userEvent.click(within(await card()).getByRole("button", { name: "Zatwierdź" }));
    expect(api.approveWord).toHaveBeenCalledWith(1);
    expect(await shown()).toBe("dog");
    expect(within(await card()).getByText("Do sprawdzenia: 1 z 1")).toBeInTheDocument();
  });

  test("Pomiń shows the next word and brings the skipped one back last", async () => {
    server([ready(1, "cat"), ready(2, "dog"), ready(3, "fish")]);
    await userEvent.click(within(await card()).getByRole("button", { name: "Pomiń" }));
    expect(await shown()).toBe("dog");
    await userEvent.click(within(await card()).getByRole("button", { name: "Pomiń" }));
    expect(await shown()).toBe("fish");
    await userEvent.click(within(await card()).getByRole("button", { name: "Pomiń" }));
    expect(await shown()).toBe("cat");
  });

  test("Popraw opens the details of the word under the card", async () => {
    server([ready(1, "cat", "kot")]);
    const c = await card();
    expect(c.querySelector(".admin-word-details")).toBeNull();
    await userEvent.click(within(c).getByRole("button", { name: "Popraw" }));
    expect(within(c).getByLabelText("Angielski")).toHaveValue("cat");
    expect(within(c).getByRole("button", { name: "Szukaj obrazków ponownie" })).toBeInTheDocument();
    expect(within(c).getAllByRole("button", { name: "Zatwierdź" })).toHaveLength(1); // the card's own
  });

  test("plays the recording once when a word appears", async () => {
    server([ready(1, "cat"), ready(2, "dog")]);
    await card();
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    expect((play.mock.contexts[0] as HTMLAudioElement).src).toContain("/media/cat.mp3");
    await userEvent.click(within(await card()).getByRole("button", { name: "Pomiń" }));
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    expect((play.mock.contexts[1] as HTMLAudioElement).src).toContain("/media/dog.mp3");
  });

  test("a refresh does not replace the word being reviewed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const translating = word({ id: 9, text: null, textPl: "ryba", status: "processing" });
    const busy = { ...translating, jobs: [{ type: "translate" as const, status: "running" as const, error: null }] };
    const { set } = server([busy, ready(2, "dog")]);
    expect(await shown()).toBe("dog");
    // Word 9, first in the list, becomes ready while "dog" is on screen.
    set([ready(9, "fish", "ryba"), ready(2, "dog")]);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(await shown()).toBe("dog");
    expect(within(await card()).getByText("Do sprawdzenia: 1 z 2")).toBeInTheDocument();
    expect(play).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  test("after the last word, a draft chapter with 2 visible words offers Opublikuj rozdział", async () => {
    const { api } = server([ready(1, "cat"), ready(2, "dog")]);
    await userEvent.click(within(await card()).getByRole("button", { name: "Zatwierdź" }));
    expect(await shown()).toBe("dog");
    await userEvent.click(within(await card()).getByRole("button", { name: "Zatwierdź" }));
    expect(await screen.findByText("Wszystko sprawdzone")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Opublikuj rozdział" }));
    expect(api.setChapterStatus).toHaveBeenCalledWith(1, "published");
  });

  test("with one visible word, the end of the review says what is still missing", async () => {
    server([ready(1, "cat")]);
    await userEvent.click(within(await card()).getByRole("button", { name: "Zatwierdź" }));
    expect(await screen.findByText("Wszystko sprawdzone")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Opublikuj rozdział" })).not.toBeInTheDocument();
  });

  test("a fix started from Popraw keeps the word on the card, details open", async () => {
    server([ready(1, "cat"), ready(2, "dog")]);
    await userEvent.click(within(await card()).getByRole("button", { name: "Popraw" }));
    await userEvent.click(within(await card()).getByRole("button", { name: "Szukaj obrazków ponownie" }));
    expect(await shown()).toBe("cat");
    expect(within(await card()).getByLabelText("Angielski")).toHaveValue("cat");
  });

  test("Zatwierdź on the card waits until the word has a picture and a recording again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // A word still translating keeps the page polling.
    const busy = word({ id: 9, text: null, textPl: "ryba", status: "processing" });
    const translating = { ...busy, jobs: [{ type: "translate" as const, status: "running" as const, error: null }] };
    const { set } = server([ready(1, "cat"), ready(2, "dog"), translating]);
    expect(await shown()).toBe("cat");
    const reworked = ready(1, "kitten", null, {
      status: "processing",
      audioUrl: null,
      jobs: [{ type: "find_images", status: "running", error: null }],
    });
    set([reworked, ready(2, "dog"), translating]);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(await shown()).toBe("kitten");
    expect(within(await card()).getByRole("button", { name: "Zatwierdź" })).toBeDisabled();
    vi.useRealTimers();
  });
});
