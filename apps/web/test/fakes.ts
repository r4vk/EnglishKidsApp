import { type Mock, vi } from "vitest";
import type { Player } from "../src/audio/player.js";

/** A player that records calls; `play` resolves immediately so prompt → word sequences run straight through. */
export type FakePlayer = {
  context: AudioContext;
  unlock: Mock<Player["unlock"]>;
  load: Mock<Player["load"]>;
  play: Mock<Player["play"]>;
  stop: Mock<Player["stop"]>;
};

export function fakePlayer(): FakePlayer {
  const ctx = {
    currentTime: 0,
    destination: {},
    createOscillator: () => ({
      type: "sine",
      frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
      connect: (n: unknown) => n,
      start: () => {},
      stop: () => {},
    }),
    createGain: () => ({
      gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
      connect: (n: unknown) => n,
    }),
  };
  const player: FakePlayer = {
    context: ctx as unknown as AudioContext,
    unlock: vi.fn(async () => {}),
    load: vi.fn(async (_url: string) => {}),
    play: vi.fn(async (_url: string) => {}),
    stop: vi.fn(),
  };
  return player;
}
