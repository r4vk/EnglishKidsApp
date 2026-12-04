import { describe, expect, it } from "vitest";
import { ContentCache, type ContentData } from "../src/content-cache.js";

const data = (title: string): ContentData => ({
  chapters: [{ id: 1, number: 1, title, coverImageUrl: null, words: [] }],
  credits: [],
});

function counter(titles: string[]) {
  let calls = 0;
  const load = async () => data(titles[Math.min(calls++, titles.length - 1)] as string);
  return { load, calls: () => calls };
}

describe("ContentCache", () => {
  it("loads once within the ttl however many readers ask", async () => {
    const src = counter(["A"]);
    let now = 0;
    const cache = new ContentCache(src.load, { ttlMs: 30_000, now: () => now });
    await cache.get();
    now = 29_999;
    await Promise.all(Array.from({ length: 15 }, () => cache.get()));
    expect(src.calls()).toBe(1);
  });

  it("shares one load between concurrent first readers", async () => {
    const src = counter(["A"]);
    const cache = new ContentCache(src.load);
    await Promise.all(Array.from({ length: 15 }, () => cache.get()));
    expect(src.calls()).toBe(1);
  });

  it("reloads after the ttl", async () => {
    const src = counter(["A", "B"]);
    let now = 0;
    const cache = new ContentCache(src.load, { ttlMs: 30_000, now: () => now });
    const first = await cache.get();
    now = 30_001;
    const second = await cache.get();
    expect(src.calls()).toBe(2);
    expect(second.etag).not.toBe(first.etag);
  });

  it("reloads immediately after invalidate", async () => {
    const src = counter(["A", "B"]);
    const cache = new ContentCache(src.load, { ttlMs: 30_000, now: () => 0 });
    await cache.get();
    cache.invalidate();
    expect((await cache.get()).bundle.chapters[0]?.title).toBe("B");
  });

  it("keeps the etag when content did not change", async () => {
    const src = counter(["A", "A"]);
    const cache = new ContentCache(src.load);
    const first = await cache.get();
    cache.invalidate();
    expect((await cache.get()).etag).toBe(first.etag);
  });

  it("retries after a failed load instead of caching the failure", async () => {
    let fail = true;
    const cache = new ContentCache(async () => {
      if (fail) throw new Error("db down");
      return data("A");
    });
    await expect(cache.get()).rejects.toThrow("db down");
    fail = false;
    expect((await cache.get()).bundle.chapters[0]?.title).toBe("A");
  });

  it("invalidate during an in-flight load makes the next reader load the new state", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let calls = 0;
    const load = async () => {
      calls++;
      if (calls === 1) {
        await gate;
        return data("old");
      }
      return data("new");
    };
    const cache = new ContentCache(load);
    const first = cache.get();
    cache.invalidate();
    release();
    expect((await first).bundle.chapters[0]?.title).toBe("old");
    expect((await cache.get()).bundle.chapters[0]?.title).toBe("new");
  });
});
