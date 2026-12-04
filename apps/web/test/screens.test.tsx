import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../src/App.js";
import { PROMPTS } from "../src/audio/prompts.js";
import { createProgressStore } from "../src/progress.js";
import { fakePlayer } from "./fakes.js";
import { bundle, chapter, word } from "./words.js";

const content = bundle(
  chapter(1, [word(1, "cat"), word(2, "dog"), word(3, "fish")]),
  chapter(2, [word(5, "apple"), word(6, "banana")]),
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

function setup() {
  const player = fakePlayer();
  const progress = createProgressStore(null);
  render(<App player={player} progress={progress} />);
  return { player, progress, user: userEvent.setup() };
}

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
  await user.click(await screen.findByRole("button", { name: "Start" }));
  await user.click(await screen.findByRole("button", { name: "Rozdział 1" }));
  const cards = await screen.findAllByTestId("exercise-card");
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

test("back goes from exercises to chapters", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  await user.click(await screen.findByRole("button", { name: "Rozdział 2" }));
  await user.click(await screen.findByRole("button", { name: "Wstecz" }));
  expect(await screen.findByRole("button", { name: "Rozdział 1" })).toBeInTheDocument();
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
  const allowed = /^[\d★☆\s]*(English)?[\d★☆\s]*$/;
  await user.click(await screen.findByRole("button", { name: "Start" }));
  await screen.findByRole("button", { name: "Rozdział 1" });
  expect(visible()).toMatch(allowed);
  await user.click(screen.getByRole("button", { name: "Rozdział 1" }));
  await screen.findAllByTestId("exercise-card");
  expect(visible().replace(/abc/g, "")).toMatch(allowed);
});

test("opening a small chapter also prefetches distractors from other chapters", async () => {
  const { player, user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  await user.click(await screen.findByRole("button", { name: "Rozdział 2" }));
  await vi.waitFor(() => expect(player.load).toHaveBeenCalledWith("/media/1.mp3"));
  expect(player.load).toHaveBeenCalledWith("/media/6.mp3");
});

test("the second tap of a double tap does not carry over to the next screen", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  await user.click(await screen.findByRole("button", { name: "Rozdział 1" }));
  const cards = await screen.findAllByTestId("exercise-card");
  // a double tap's second click (detail 2) lands on the card that took the chapter card's place
  fireEvent.click(cards[0] as HTMLElement, { detail: 2 });
  expect(screen.queryByTestId("exercise")).not.toBeInTheDocument();
  expect(screen.getAllByTestId("exercise-card")).toHaveLength(9);
  // an ordinary tap still works
  fireEvent.click(cards[0] as HTMLElement, { detail: 1 });
  expect(await screen.findByTestId("exercise")).toBeInTheDocument();
});

test("a double tap reported as two single taps (iOS) is caught by its position", async () => {
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  const card = await screen.findByRole("button", { name: "Rozdział 1" });
  fireEvent.click(card, { detail: 1, clientX: 120, clientY: 200 });
  const tiles = await screen.findAllByTestId("exercise-card");
  // the second tap of the double tap: same spot, detail 1, right after the screen changed
  fireEvent.click(tiles[0] as HTMLElement, { detail: 1, clientX: 122, clientY: 198 });
  expect(screen.queryByTestId("exercise")).not.toBeInTheDocument();
  // a tap somewhere else is a new, deliberate tap
  fireEvent.click(tiles[1] as HTMLElement, { detail: 1, clientX: 400, clientY: 500 });
  expect(await screen.findByTestId("exercise")).toBeInTheDocument();
});

test("the app keeps one browser history entry however deep the child goes", async () => {
  const before = window.history.length;
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "Start" }));
  await user.click(await screen.findByRole("button", { name: "Rozdział 1" }));
  await user.click((await screen.findAllByTestId("exercise-card"))[1] as HTMLElement);
  await screen.findByTestId("exercise");
  expect(window.history.length).toBe(before + 1);
  await user.click(screen.getByRole("button", { name: "Wstecz" }));
  expect(await screen.findAllByTestId("exercise-card")).toHaveLength(9);
  await user.click(screen.getByRole("button", { name: "Wstecz" }));
  expect(await screen.findByRole("button", { name: "Rozdział 1" })).toBeInTheDocument();
  expect(window.history.length).toBe(before + 1);
});

test("the start screen links to the admin panel with an icon, no text", async () => {
  setup();
  await screen.findByRole("button", { name: "Start" });
  const link = screen.getByRole("link", { name: "Panel administratora" });
  expect(link).toHaveAttribute("href", "/admin");
  expect(link.textContent).toBe("");
});
