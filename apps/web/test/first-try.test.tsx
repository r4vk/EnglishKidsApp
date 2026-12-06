import { afterEach, expect, test, vi } from "vitest";
import { option, renderSession, settle, stimulusId, wrongOption } from "./module-helpers.js";

afterEach(() => vi.useRealTimers());

type Clicker = { click: (el: Element) => Promise<void> };
async function answer(user: Clicker) {
  await user.click(option(stimulusId()));
  await settle();
}
async function missThenAnswer(user: Clicker) {
  const id = stimulusId();
  await user.click(wrongOption(id));
  await settle();
  await answer(user);
  return id;
}

test("a mistake costs the star of its kind only, in every chosen chapter", async () => {
  // chapters 1 and 3: six words, four in snd-img then two in img-txt
  const { user, progress } = renderSession(["snd-img", "img-txt"], [1, 3]);
  await settle();
  await missThenAnswer(user);
  for (let i = 0; i < 5; i++) await answer(user);
  for (const id of [1, 3]) {
    expect(progress.isDone(id, "snd-img")).toBe(false);
    expect(progress.isDone(id, "img-txt")).toBe(true);
  }
});

test("the session reports how many words went right the first time and which did not", async () => {
  const { user, onDone } = renderSession(["snd-img", "img-txt"], [1, 3]);
  await settle();
  const missed = await missThenAnswer(user);
  for (let i = 0; i < 3; i++) await answer(user);
  const missedLater = await missThenAnswer(user); // first img-txt question
  await answer(user);
  expect(onDone).toHaveBeenCalledTimes(1);
  const result = onDone.mock.calls[0]?.[0];
  expect(result.total).toBe(6);
  expect(result.firstTry).toBe(4);
  expect(result.missed.map((w: { id: number }) => w.id)).toEqual([missed, missedLater]);
});

test("two mistakes on one word count it once", async () => {
  const { user, onDone } = renderSession(["snd-img"], [1]);
  await settle();
  const id = stimulusId();
  await user.click(wrongOption(id));
  await settle();
  await user.click(wrongOption(id));
  await settle();
  await answer(user);
  await answer(user);
  const result = onDone.mock.calls[0]?.[0];
  expect(result).toMatchObject({ total: 2, firstTry: 1 });
  expect(result.missed).toHaveLength(1);
});

test("a session with no mistakes reports every word right and no list", async () => {
  const { user, onDone, progress } = renderSession(["snd-img"], [1]);
  await settle();
  await answer(user);
  await answer(user);
  expect(onDone.mock.calls[0]?.[0]).toEqual({ total: 2, firstTry: 2, missed: [] });
  expect(progress.isDone(1, "snd-img")).toBe(true);
});
