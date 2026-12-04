import type { AdminWord, AiStatus } from "@ek/shared";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { adminApi } from "../src/admin/api.js";
import { ChapterPage } from "../src/admin/ChapterPage.js";
import { ChaptersPage } from "../src/admin/ChaptersPage.js";
import { detail, fakeApi, word } from "./admin-fakes.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const complete = (over: Partial<AdminWord> = {}) =>
  word({ imageUrl: "/media/a.webp", audioUrl: "/media/a.mp3", status: "needs_review", ...over });
const ai = (over: Partial<AiStatus> = {}): AiStatus => ({
  provider: "openai",
  spentUsd: 0,
  budgetUsd: 5,
  exhausted: false,
  queued: 0,
  running: 0,
  failed: 0,
  ...over,
});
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

describe("AI pipeline in the chapter page", () => {
  test("a processing word shows w toku and the chapter refreshes until it is done", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const processing = word({ status: "processing", jobs: [{ type: "find_images", status: "queued", error: null }] });
    const chapter = vi
      .fn()
      .mockResolvedValueOnce(detail([processing]))
      .mockResolvedValue(detail([complete()]));
    render(<ChapterPage api={fakeApi({ chapter })} chapterId={1} onBack={() => {}} />);
    expect(within(await row("cat")).getByText("w toku…")).toBeInTheDocument();
    expect(chapter).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(chapter).toHaveBeenCalledTimes(2);
    expect(within(await row("cat")).getByText("do zatwierdzenia")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(9000));
    expect(chapter).toHaveBeenCalledTimes(2);
  });

  test("polling stops when the page unmounts", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const processing = word({
      status: "processing",
      jobs: [{ type: "generate_audio", status: "running", error: null }],
    });
    const chapter = vi.fn(async () => detail([processing]));
    const { unmount } = render(<ChapterPage api={fakeApi({ chapter })} chapterId={1} onBack={() => {}} />);
    await row("cat");
    unmount();
    await vi.advanceTimersByTimeAsync(9000);
    expect(chapter).toHaveBeenCalledTimes(1);
  });

  test("a failed word shows the job error and Ponów retries it", async () => {
    const failed = word({
      status: "failed",
      imageUrl: "/media/a.webp",
      jobs: [{ type: "generate_audio", status: "failed", error: "OpenAI 500: down" }],
    });
    const api = fakeApi({ chapter: vi.fn(async () => detail([failed])) });
    render(<ChapterPage api={api} chapterId={1} onBack={() => {}} />);
    const r = await row("cat");
    expect(within(r).getByText("błąd")).toBeInTheDocument();
    expect(within(r).getByText("Generowanie wymowy: OpenAI 500: down")).toBeInTheDocument();
    await userEvent.click(within(r).getByRole("button", { name: "Ponów" }));
    expect(api.retryWord).toHaveBeenCalledWith(10);
  });

  test("the AI buttons call their endpoints and update the row", async () => {
    const api = fakeApi({ chapter: vi.fn(async () => detail([complete()])) });
    render(<ChapterPage api={api} chapterId={1} onBack={() => {}} />);
    const r = await open("cat");
    await userEvent.click(within(r).getByRole("button", { name: "Szukaj obrazków ponownie" }));
    await userEvent.click(within(r).getByRole("button", { name: "Wygeneruj obrazek AI" }));
    await userEvent.click(within(r).getByRole("button", { name: "Wygeneruj wymowę ponownie" }));
    expect(api.searchImages).toHaveBeenCalledWith(10);
    expect(api.generateImage).toHaveBeenCalledWith(10);
    expect(api.generateAudio).toHaveBeenCalledWith(10);
    expect(api.chapter).toHaveBeenCalledTimes(4); // reloaded after each
  });

  test("Wygeneruj wymowę ponownie is disabled while pronunciation is being generated", async () => {
    const busy = complete({ status: "processing", jobs: [{ type: "generate_audio", status: "running", error: null }] });
    render(
      <ChapterPage api={fakeApi({ chapter: vi.fn(async () => detail([busy])) })} chapterId={1} onBack={() => {}} />,
    );
    const r = await open("cat");
    expect(within(r).getByRole("button", { name: "Wygeneruj wymowę ponownie" })).toBeDisabled();
    expect(within(r).getByRole("button", { name: "Szukaj obrazków ponownie" })).toBeEnabled();
  });

  test("new pronunciation for an approved word asks first; new pictures do not", async () => {
    const api = fakeApi({ chapter: vi.fn(async () => detail([complete({ status: "approved" })])) });
    render(<ChapterPage api={api} chapterId={1} onBack={() => {}} />);
    await userEvent.click(await screen.findByText("Zatwierdzone (1)"));
    const r = await open("cat");
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await userEvent.click(within(r).getByRole("button", { name: "Wygeneruj obrazek AI" }));
    expect(api.generateImage).toHaveBeenCalledWith(10);
    expect(confirm).not.toHaveBeenCalled();
    await userEvent.click(within(r).getByRole("button", { name: "Wygeneruj wymowę ponownie" }));
    expect(api.generateAudio).not.toHaveBeenCalled();
    await userEvent.click(within(r).getByRole("button", { name: "Wygeneruj wymowę ponownie" }));
    expect(api.generateAudio).toHaveBeenCalledWith(10);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  test("Zatwierdź waits while pronunciation is being generated", async () => {
    const busy = complete({ status: "processing", jobs: [{ type: "generate_audio", status: "queued", error: null }] });
    render(
      <ChapterPage api={fakeApi({ chapter: vi.fn(async () => detail([busy])) })} chapterId={1} onBack={() => {}} />,
    );
    expect(within(await open("cat")).getByRole("button", { name: "Zatwierdź" })).toBeDisabled();
  });

  test("the budget banner is read again after an AI action", async () => {
    const api = fakeApi({ chapter: vi.fn(async () => detail([complete()])) });
    render(<ChapterPage api={api} chapterId={1} onBack={() => {}} />);
    const r = await open("cat");
    await vi.waitFor(() => expect(api.aiStatus).toHaveBeenCalledTimes(1));
    await userEvent.click(within(r).getByRole("button", { name: "Wygeneruj obrazek AI" }));
    await vi.waitFor(() => expect(api.aiStatus).toHaveBeenCalledTimes(2));
  });

  test("a poll reply that started before an action does not overwrite the newer state", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const processing = word({ status: "processing", jobs: [{ type: "find_images", status: "queued", error: null }] });
    let answerPoll: (d: ReturnType<typeof detail>) => void = () => {};
    const chapter = vi
      .fn()
      .mockResolvedValueOnce(detail([processing]))
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            answerPoll = r;
          }),
      )
      .mockResolvedValue(detail([complete()]));
    const api = fakeApi({ chapter });
    render(<ChapterPage api={api} chapterId={1} onBack={() => {}} />);
    const r = await open("cat");
    await act(() => vi.advanceTimersByTimeAsync(3000)); // the poll is now waiting for the server
    expect(chapter).toHaveBeenCalledTimes(2);
    await userEvent.click(within(r).getByRole("button", { name: "Wygeneruj obrazek AI" }));
    expect(within(await row("cat")).getByText("do zatwierdzenia")).toBeInTheDocument();
    await act(async () => answerPoll(detail([processing])));
    expect(within(await row("cat")).getByText("do zatwierdzenia")).toBeInTheDocument();
  });

  test("the budget banner appears when the budget is exhausted", async () => {
    const api = fakeApi({ aiStatus: vi.fn(async () => ai({ spentUsd: 5.0012, exhausted: true })) });
    render(<ChapterPage api={api} chapterId={1} onBack={() => {}} />);
    expect(
      await screen.findByText(
        "Budżet AI na ten miesiąc się wyczerpał (wydano 5,00 z 5,00 USD). Nowe zadania poczekają do przyszłego miesiąca albo do podniesienia EK_MONTHLY_BUDGET_USD.",
      ),
    ).toBeInTheDocument();
  });
});

describe("AI pipeline in the chapters page", () => {
  test("the chapters page shows the monthly AI spending", async () => {
    const api = fakeApi({ aiStatus: vi.fn(async () => ai({ provider: "mock", spentUsd: 1.234 })) });
    render(<ChaptersPage api={api} onOpen={() => {}} />);
    expect(
      await screen.findByText("AI: wydano 1,23 z 5,00 USD w tym miesiącu (atrapa, bez OpenAI)"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/wyczerpał/)).not.toBeInTheDocument();
  });

  test("the AI client calls the pipeline endpoints", async () => {
    const urls: string[] = [];
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      urls.push(`${init?.method} ${String(url)}`);
      const body = String(url).endsWith("/ai") ? ai() : word();
      return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    });
    const api = adminApi({ fetch: fetch as typeof globalThis.fetch });
    await api.aiStatus();
    await api.searchImages(3);
    await api.generateImage(3);
    await api.generateAudio(3);
    await api.retryWord(3);
    expect(urls).toEqual([
      "GET /api/admin/ai",
      "POST /api/admin/words/3/search-images",
      "POST /api/admin/words/3/generate-image",
      "POST /api/admin/words/3/generate-audio",
      "POST /api/admin/words/3/retry",
    ]);
  });
});
