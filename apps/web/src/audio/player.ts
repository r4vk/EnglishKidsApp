/**
 * One shared Web Audio player. Sounds are fetched and decoded ahead of time (spec 6.5), so playback
 * starts instantly and works offline once the files are cached. Only one sound plays at a time.
 */
export type Player = {
  /** Call inside a user gesture (the Start button): wakes the audio context, also on iOS. */
  unlock(): Promise<void>;
  load(url: string): Promise<void>;
  /** Resolves when the sound ends, is interrupted by another `play` / `stop`, or cannot be loaded. Never rejects. */
  play(url: string): Promise<void>;
  stop(): void;
  context: AudioContext;
};

type Deps = { ctx: AudioContext; fetch: typeof fetch; nav?: Navigator };

export function createPlayer({ ctx, fetch, nav }: Deps): Player {
  const buffers = new Map<string, AudioBuffer>();
  const loading = new Map<string, Promise<void>>();
  let current: { src: AudioBufferSourceNode; done: () => void } | null = null;
  let generation = 0;

  const load = (url: string): Promise<void> => {
    if (buffers.has(url)) return Promise.resolve();
    const pending = loading.get(url);
    if (pending) return pending;
    const p = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`audio ${res.status}: ${url}`);
      buffers.set(url, await ctx.decodeAudioData(await res.arrayBuffer()));
    })().finally(() => loading.delete(url));
    loading.set(url, p);
    return p;
  };

  const stop = () => {
    generation++;
    const c = current;
    current = null;
    if (!c) return;
    try {
      c.src.stop();
    } catch {
      // already stopped
    }
    c.done();
  };

  return {
    context: ctx,
    load,
    stop,
    async unlock() {
      // iOS mutes Web Audio when the ring switch is on silent unless the session is "playback".
      const session = (nav as { audioSession?: { type: string } } | undefined)?.audioSession;
      if (session) session.type = "playback";
      await ctx.resume();
      const silent = ctx.createBufferSource();
      silent.buffer = ctx.createBuffer(1, 1, 22050);
      silent.connect(ctx.destination);
      silent.start();
    },
    async play(url) {
      stop();
      const mine = generation;
      // Safari lets audio wake only in the tap's own tick, so before awaiting the file, not after.
      // Not only "suspended": iOS reports "interrupted" after a call or Siri.
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
      try {
        await load(url);
      } catch (e) {
        // A missing or broken sound must not stop the exercise; the child just does not hear it.
        console.warn("audio:", e);
        return;
      }
      if (mine !== generation) return;
      const src = ctx.createBufferSource();
      src.buffer = buffers.get(url) ?? null;
      src.connect(ctx.destination);
      await new Promise<void>((resolve) => {
        const done = () => {
          if (current?.src === src) current = null;
          resolve();
        };
        current = { src, done };
        src.onended = done;
        src.start();
      });
    },
  };
}

/** Events Safari counts as a user gesture that may start audio. */
const TAP_EVENTS = ["touchend", "click", "keydown"] as const;

/**
 * Wakes the audio context on any tap while it is not running: Safari suspends it when the tab goes to the
 * background, the screen locks or a call comes in, and only a gesture may wake it again. Returns the cleanup.
 */
export function wakeOnTap(target: EventTarget, player: Player): () => void {
  const wake = () => {
    if (player.context.state !== "running") void player.unlock().catch(() => {});
  };
  for (const e of TAP_EVENTS) target.addEventListener(e, wake, { capture: true });
  return () => {
    for (const e of TAP_EVENTS) target.removeEventListener(e, wake, { capture: true });
  };
}
