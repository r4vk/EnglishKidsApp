import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../src/App.js";
import { PROMPTS } from "../src/audio/prompts.js";
import { createSelectionStore } from "../src/engine/selection.js";
import { createProgressStore } from "../src/progress.js";
import { fakePlayer } from "./fakes.js";
import { bundle, chapter, word } from "./words.js";

const content = bundle(
  chapter(1, [word(1, "cat"), word(2, "dog"), word(3, "fish")]),
  chapter(2, [word(5, "apple"), word(6, "banana")]),
  chapter(3, [word(7, "red"), word(8, "blue")]),
  chapter(4, [word(9, "pink")]),
);

function mockFetch(ok = true) {
  const fn = vi.fn(async (url: string) => {
    if (!ok) throw new TypeError("offline");
    if (url === "/api/content") return Response.json(content);
    return new Response("x");
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => mockFetch());
afterEach(() => vi.unstubAllGlobals());

function setup(selection = createSelectionStore(null)) {
  const player = fakePlayer();
  const progress = createProgressStore(null);
  const view = render(<App player={player} progress={progress} selection={selection} />);
  return { player, progress, selection, view, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;
const chapterBtn = (n: number) => screen.findByRole("button", { name: `Rozdział ${n}` });
/** Start, tap the given chapters, then ▶. */
async function openChapters(user: User, ...numbers: number[]) {
  await user.click(await screen.findByRole("button", { name: "Start" }));
  for (const n of numbers) await user.click(await chapterBtn(n));
  await user.click(screen.getByRole("button", { name: "Dalej" }));
  return screen.findAllByTestId("exercise-card");
}
const card = (kind: string) =>
  document.querySelector(`[data-testid="exercise-card"][data-kind="${kind}"]`) as HTMLElement;

test("start button unlocks audio and opens chapters", async () => {
  const { player, user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  expect(player.unlock).toHaveBeenCalled();
  expect(await screen.findByRole("button", { name: "Rozdział 1" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Rozdział 2" })).toBeInTheDocument();
  expect(player.play).toHaveBeenCalledWith(PROMPTS["pick-chapter"]);
});

test("chapters show number and stars from progress", async () => {
  const { progress, user } = setup();
  progress.markDone(1, "snd-img");
  await user.click(await screen.findByRole("button", { name: "Start" }));
  const ch1 = await screen.findByRole("button", { name: "Rozdział 1" });
  expect(within(ch1).getByText("1")).toBeInTheDocument();
  expect(within(ch1).getByLabelText("1 z 5 gwiazdek")).toBeInTheDocument();
  expect(
    within(screen.getByRole("button", { name: "Rozdział 2" })).getByLabelText("0 z 5 gwiazdek"),
  ).toBeInTheDocument();
});

test("exercise menu lists nine kinds in order with done badge", async () => {
  const { progress, player, user } = setup();
  progress.markDone(1, "img-txt");
  const cards = await openChapters(user, 1);
  expect(cards.map((c) => c.dataset.kind)).toEqual([
    "yes-no",
    "snd-img",
    "img-txt",
    "snd-txt",
    "txt-img",
    "img-snd",
    "txt-snd",
    "match-img-txt",
    "match-img-snd",
  ]);
  expect(cards.map((c) => c.dataset.done)).toEqual(["false", "false", "true", ...Array(6).fill("false")]);
  expect(player.play).toHaveBeenCalledWith(PROMPTS["pick-exercise"]);
  // the chapter's pronunciations are decoded ahead of time
  await vi.waitFor(() => expect(player.load).toHaveBeenCalledWith("/media/3.mp3"));
});

test("back goes from exercises to chapters, with the chosen chapters still marked", async () => {
  const { user } = setup();
  await openChapters(user, 2);
  await user.click(await screen.findByRole("button", { name: "Wstecz" }));
  expect(await chapterBtn(2)).toHaveAttribute("aria-pressed", "true");
  expect(await chapterBtn(1)).toHaveAttribute("aria-pressed", "false");
});

test("the speech bubble repeats the instruction", async () => {
  const { player, user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  await screen.findByRole("button", { name: "Rozdział 1" });
  player.play.mockClear();
  await user.click(screen.getByRole("button", { name: "Powtórz polecenie" }));
  expect(player.play).toHaveBeenCalledWith(PROMPTS["pick-chapter"]);
});

test("shows a retry button when content fails to load", async () => {
  mockFetch(false);
  const { user } = setup();
  const retry = await screen.findByRole("button", { name: "Spróbuj ponownie" });
  mockFetch(true);
  await user.click(retry);
  expect(await screen.findByRole("button", { name: "Start" })).toBeInTheDocument();
});

test("no visible Polish text on child screens", async () => {
  const { user } = setup();
  const visible = () => document.body.textContent ?? "";
  const allowed = /^[\d★☆✓\s]*(English)?[\d★☆✓\s]*$/; // ✓ marks a chosen sticker
  await user.click(await screen.findByRole("button", { name: "Start" }));
  await screen.findByRole("button", { name: "Rozdział 1" });
  expect(visible()).toMatch(allowed);
  await user.click(screen.getByRole("button", { name: "Rozdział 1" }));
  expect(visible()).toMatch(allowed);
  await user.click(screen.getByRole("button", { name: "Dalej" }));
  await screen.findAllByTestId("exercise-card");
  expect(visible().replace(/abc/g, "")).toMatch(allowed);
});

test("opening a small chapter also prefetches distractors from other chapters", async () => {
  const { player, user } = setup();
  await openChapters(user, 2);
  await vi.waitFor(() => expect(player.load).toHaveBeenCalledWith("/media/1.mp3"));
  expect(player.load).toHaveBeenCalledWith("/media/6.mp3");
});

test("the second tap of a double tap does not carry over to the next screen", async () => {
  const { user } = setup();
  const cards = await openChapters(user, 1);
  // a double tap's second click (detail 2) lands on the card that took the ▶ button's place
  fireEvent.click(cards[0] as HTMLElement, { detail: 2 });
  expect(cards[0]).toHaveAttribute("aria-pressed", "false");
  // an ordinary tap still works
  fireEvent.click(cards[0] as HTMLElement, { detail: 1 });
  expect(cards[0]).toHaveAttribute("aria-pressed", "true");
});

test("a double tap reported as two single taps (iOS) is caught by its position", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  await user.click(await chapterBtn(1));
  fireEvent.click(screen.getByRole("button", { name: "Dalej" }), { detail: 1, clientX: 120, clientY: 200 });
  const tiles = await screen.findAllByTestId("exercise-card");
  // the second tap of the double tap: same spot, detail 1, right after the screen changed
  fireEvent.click(tiles[0] as HTMLElement, { detail: 1, clientX: 122, clientY: 198 });
  expect(tiles[0]).toHaveAttribute("aria-pressed", "false");
  // a tap somewhere else is a new, deliberate tap
  fireEvent.click(tiles[1] as HTMLElement, { detail: 1, clientX: 400, clientY: 500 });
  expect(tiles[1]).toHaveAttribute("aria-pressed", "true");
});

test("a quick second tap on the same sticker does not undo the first", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  const ch = await chapterBtn(3);
  fireEvent.click(ch, { detail: 1, clientX: 50, clientY: 50 });
  fireEvent.click(ch, { detail: 1, clientX: 52, clientY: 51 });
  expect(ch).toHaveAttribute("aria-pressed", "true");
});

test("the app keeps one browser history entry however deep the child goes", async () => {
  const before = window.history.length;
  const { user } = setup();
  await openChapters(user, 1);
  await user.click(card("snd-img"));
  await user.click(screen.getByRole("button", { name: "Zaczynamy" }));
  await screen.findByTestId("exercise");
  expect(window.history.length).toBe(before + 1);
  await user.click(screen.getByRole("button", { name: "Wstecz" }));
  expect(await screen.findAllByTestId("exercise-card")).toHaveLength(9);
  await user.click(screen.getByRole("button", { name: "Wstecz" }));
  expect(await chapterBtn(1)).toBeInTheDocument();
  expect(window.history.length).toBe(before + 1);
});

test("a child picks up to three chapters; a fourth only shakes", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  expect(screen.queryByRole("button", { name: "Dalej" })).not.toBeInTheDocument();
  for (const n of [1, 2, 3]) await user.click(await chapterBtn(n));
  await user.click(await chapterBtn(4));
  expect(await chapterBtn(4)).toHaveAttribute("aria-pressed", "false");
  expect(await chapterBtn(4)).toHaveClass("oops");
  expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(3);
  await user.click(await chapterBtn(2));
  await user.click(await chapterBtn(4));
  expect(await chapterBtn(4)).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Dalej" })).toBeInTheDocument();
});

test("the session mixes the words of the chosen chapters with the chosen kinds", async () => {
  const { user, player } = setup();
  await openChapters(user, 1, 2);
  expect(screen.queryByRole("button", { name: "Zaczynamy" })).not.toBeInTheDocument();
  await user.click(card("snd-img"));
  await user.click(card("img-txt"));
  await user.click(screen.getByRole("button", { name: "Zaczynamy" }));
  expect((await screen.findByTestId("exercise")).dataset.kind).toBe("snd-img");
  expect(screen.getByRole("img", { name: "0 z 5" })).toBeInTheDocument(); // 3 + 2 words
  // words of both chapters are decoded ahead, plus distractors from the others
  await vi.waitFor(() => expect(player.load).toHaveBeenCalledWith("/media/6.mp3"));
  expect(player.load).toHaveBeenCalledWith("/media/1.mp3");
});

test("exercise stars show kinds done in every chosen chapter", async () => {
  const { progress, user } = setup();
  progress.markDone(1, "yes-no");
  progress.markDone(2, "yes-no");
  progress.markDone(1, "snd-img");
  await openChapters(user, 1, 2);
  expect(card("yes-no").dataset.done).toBe("true");
  expect(card("snd-img").dataset.done).toBe("false");
});

test("the choice is remembered on this device", async () => {
  const selection = createSelectionStore(null);
  const first = setup(selection);
  await openChapters(first.user, 2, 1);
  await first.user.click(card("txt-img"));
  await first.user.click(screen.getByRole("button", { name: "Zaczynamy" }));
  await screen.findByTestId("exercise");
  expect(selection.get()).toEqual({ chapters: [2, 1], kinds: ["txt-img"] });
  first.view.unmount();

  const { user } = setup(selection);
  await user.click(await screen.findByRole("button", { name: "Start" }));
  expect(await chapterBtn(1)).toHaveAttribute("aria-pressed", "true");
  expect(await chapterBtn(2)).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("button", { name: "Dalej" }));
  await screen.findAllByTestId("exercise-card");
  expect(card("txt-img")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Zaczynamy" })).toBeInTheDocument();
});

test("the start screen links to the admin panel with an icon, no text", async () => {
  setup();
  await screen.findByRole("button", { name: "Start" });
  const link = screen.getByRole("link", { name: "Panel administratora" });
  expect(link).toHaveAttribute("href", "/admin");
  expect(link.textContent).toBe("");
});
