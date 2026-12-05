import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { mockProvider } from "../src/ai/mock-provider.js";

const ai = mockProvider();
const input = (title: string) => ({
  word: "apple",
  hint: null,
  scene: "an apple",
  title,
  image: new Uint8Array(),
  mime: "image/webp",
});

describe("mock AI provider", () => {
  it("mock scores a matching title high and others low", async () => {
    expect((await ai.scoreImage(input("Red Apple"), { usd: 0 })).score).toBe(9);
    expect((await ai.scoreImage(input("A dog"), { usd: 0 })).score).toBe(2);
  });

  it("mock generates two different images that sharp can read", async () => {
    const [a, b] = await ai.generateImages({ word: "kiwi", scene: "a kiwi" }, { usd: 0 });
    expect(Buffer.from(a!).equals(Buffer.from(b!))).toBe(false);
    expect((await sharp(a!).metadata()).width).toBeGreaterThan(0);
  });

  it("mock speaks the seed recording of a known word", async () => {
    const seed = readFileSync(new URL("../seed-assets/cat.mp3", import.meta.url));
    expect(Buffer.from(await ai.speak("cat", { usd: 0 })).equals(seed)).toBe(true);
    expect((await ai.speak("kiwi", { usd: 0 })).length).toBeGreaterThan(0);
  });

  it("mock translate is deterministic", async () => {
    expect(await ai.translate({ text: "kot", from: "pl" }, { usd: 0 })).toBe("cat");
    expect(await ai.translate({ text: "piórnik", from: "pl" }, { usd: 0 })).toBe("pencil case");
    expect(await ai.translate({ text: "dog", from: "en" }, { usd: 0 })).toBe("pies");
    expect(await ai.translate({ text: "krzesło", from: "pl" }, { usd: 0 })).toBe("krzesło-en");
    expect(await ai.translate({ text: "chair", from: "en" }, { usd: 0 })).toBe("chair-pl");
  });
});
