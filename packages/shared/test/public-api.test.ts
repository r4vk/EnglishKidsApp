import { describe, expect, it } from "vitest";
import { ContentBundle, PublicWord } from "../src/index.js";

describe("public api schemas", () => {
  it("accepts a valid word", () => {
    expect(
      PublicWord.parse({ id: 1, text: "ice cream", imageUrl: "/media/a.webp", audioUrl: "/media/b.mp3" }).text,
    ).toBe("ice cream");
  });

  it("rejects a word without audio", () => {
    expect(() => PublicWord.parse({ id: 1, text: "cat", imageUrl: "/media/a.webp" })).toThrow();
  });

  it("parses a content bundle with nested words", () => {
    const bundle = ContentBundle.parse({
      version: "abc",
      chapters: [
        {
          id: 1,
          number: 1,
          title: "Animals",
          coverImageUrl: "/media/a.svg",
          words: [{ id: 1, text: "cat", imageUrl: "/media/a.svg", audioUrl: "/media/a.mp3" }],
        },
      ],
    });
    expect(bundle.chapters[0]?.words[0]?.text).toBe("cat");
  });
});
