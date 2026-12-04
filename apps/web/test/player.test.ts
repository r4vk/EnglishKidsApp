import { expect, test, vi } from "vitest";
import { createPlayer, wakeOnTap } from "../src/audio/player.js";

type FakeSource = {
  buffer: unknown;
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onended: (() => void) | null;
};

function fakeCtx() {
  const sources: FakeSource[] = [];
  const ctx = {
    state: "suspended",
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = "running";
    }),
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => ({ duration: 1, data })),
    createBuffer: vi.fn(() => ({ silent: true })),
    createBufferSource: vi.fn(() => {
      const s: FakeSource = {
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(() => s.onended?.()),
        onended: null,
      };
      sources.push(s);
      return s;
    }),
  };
  return { ctx, sources, asCtx: ctx as unknown as AudioContext };
}

const okFetch = () => vi.fn(async () => new Response(new ArrayBuffer(8)));

test("unlock sets audio session to playback when available", async () => {
  const { asCtx, ctx, sources } = fakeCtx();
  const nav = { audioSession: { type: "auto" } } as unknown as Navigator;
  await createPlayer({ ctx: asCtx, fetch: okFetch(), nav }).unlock();
  expect((nav as unknown as { audioSession: { type: string } }).audioSession.type).toBe("playback");
  expect(ctx.resume).toHaveBeenCalled();
  expect(sources[0]?.start).toHaveBeenCalled(); // silent buffer primes iOS
});

test("unlock works without audioSession", async () => {
  const { asCtx, ctx } = fakeCtx();
  await createPlayer({ ctx: asCtx, fetch: okFetch(), nav: {} as Navigator }).unlock();
  expect(ctx.resume).toHaveBeenCalled();
});

test("load fetches and decodes a url once for concurrent calls", async () => {
  const { asCtx, ctx } = fakeCtx();
  const fetch = okFetch();
  const player = createPlayer({ ctx: asCtx, fetch });
  await Promise.all([player.load("/media/a.mp3"), player.load("/media/a.mp3")]);
  await player.load("/media/a.mp3");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(ctx.decodeAudioData).toHaveBeenCalledTimes(1);
});

test("a failed load is retried next time", async () => {
  const { asCtx } = fakeCtx();
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValue(new Response(new ArrayBuffer(8)));
  const player = createPlayer({ ctx: asCtx, fetch });
  await expect(player.load("/media/a.mp3")).rejects.toThrow("offline");
  await expect(player.load("/media/a.mp3")).resolves.toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("a non-ok response is a failed load", async () => {
  const { asCtx } = fakeCtx();
  const player = createPlayer({ ctx: asCtx, fetch: vi.fn(async () => new Response("", { status: 404 })) });
  await expect(player.load("/media/x.mp3")).rejects.toThrow();
});

test("play stops the previous sound", async () => {
  const { asCtx, sources } = fakeCtx();
  const player = createPlayer({ ctx: asCtx, fetch: okFetch() });
  const first = player.play("/media/a.mp3");
  await vi.waitFor(() => expect(sources).toHaveLength(1));
  void player.play("/media/b.mp3");
  await first; // resolves because it was stopped
  expect(sources[0]?.stop).toHaveBeenCalled();
  await vi.waitFor(() => expect(sources).toHaveLength(2));
});

test("play resolves when the sound ends", async () => {
  const { asCtx, sources } = fakeCtx();
  const player = createPlayer({ ctx: asCtx, fetch: okFetch() });
  let done = false;
  const p = player.play("/media/a.mp3").then(() => {
    done = true;
  });
  await vi.waitFor(() => expect(sources[0]?.start).toHaveBeenCalled());
  expect(done).toBe(false);
  sources[0]?.onended?.();
  await p;
  expect(done).toBe(true);
});

test("stop silences the current sound", async () => {
  const { asCtx, sources } = fakeCtx();
  const player = createPlayer({ ctx: asCtx, fetch: okFetch() });
  const p = player.play("/media/a.mp3");
  await vi.waitFor(() => expect(sources[0]?.start).toHaveBeenCalled());
  player.stop();
  await p;
  expect(sources[0]?.stop).toHaveBeenCalled();
});

// iOS puts the context in "interrupted" after a phone call or Siri; it must come back on the next tap.
test("play resumes an interrupted context", async () => {
  const { asCtx, ctx } = fakeCtx();
  ctx.state = "interrupted";
  const player = createPlayer({ ctx: asCtx, fetch: okFetch() });
  void player.play("/media/a.mp3");
  await vi.waitFor(() => expect(ctx.resume).toHaveBeenCalled());
});

test("play does not resume a running context", async () => {
  const { asCtx, ctx, sources } = fakeCtx();
  ctx.state = "running";
  const player = createPlayer({ ctx: asCtx, fetch: okFetch() });
  void player.play("/media/a.mp3");
  await vi.waitFor(() => expect(sources[0]?.start).toHaveBeenCalled());
  expect(ctx.resume).not.toHaveBeenCalled();
});

test("play never rejects: a sound that cannot load is skipped", async () => {
  const { asCtx } = fakeCtx();
  const player = createPlayer({ ctx: asCtx, fetch: vi.fn(async () => new Response("", { status: 404 })) });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await expect(player.play("/media/missing.mp3")).resolves.toBeUndefined();
  warn.mockRestore();
});

test("play wakes a sleeping context at once, before the sound has loaded (Safari needs the tap's own tick)", () => {
  const { asCtx, ctx } = fakeCtx();
  const player = createPlayer({ ctx: asCtx, fetch: vi.fn(() => new Promise<Response>(() => {})) });
  void player.play("/media/a.mp3");
  expect(ctx.resume).toHaveBeenCalledTimes(1);
});

test("any tap wakes audio that went to sleep (tab in the background, a call), and nothing when it runs", async () => {
  const { asCtx, ctx } = fakeCtx();
  const player = createPlayer({ ctx: asCtx, fetch: okFetch() });
  const page = new EventTarget();
  const disarm = wakeOnTap(page, player);
  page.dispatchEvent(new Event("touchend"));
  expect(ctx.resume).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  page.dispatchEvent(new Event("click"));
  expect(ctx.resume).toHaveBeenCalledTimes(1); // running now
  ctx.state = "interrupted";
  page.dispatchEvent(new Event("keydown"));
  expect(ctx.resume).toHaveBeenCalledTimes(2);
  disarm();
  ctx.state = "suspended";
  page.dispatchEvent(new Event("click"));
  expect(ctx.resume).toHaveBeenCalledTimes(2);
});
