import { describe, expect, it } from "vitest";
import { ChapterWordsResponse, PublicWord } from "../src/index.js";

describe("public api schemas", () => {
  it("accepts a valid word", () => {
    expect(
      PublicWord.parse({ id: 1, text: "ice cream", imageUrl: "/media/a.webp", audioUrl: "/media/b.mp3" }).text,
    ).toBe("ice cream");
  });

  it("rejects a word without audio", () => {
    expect(() => PublicWord.parse({ id: 1, text: "cat", imageUrl: "/media/a.webp" })).toThrow();
  });

  it("defaults extras to an empty list", () => {
    expect(ChapterWordsResponse.parse({ words: [] }).extras).toEqual([]);
  });
});
