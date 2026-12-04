import { describe, expect, it } from "vitest";
import { normalizeLicense, USER_AGENT } from "../src/ai/image-source.js";
import { AiError } from "../src/ai/provider.js";
import { seedImageSource } from "../src/ai/seed-source.js";
import { webImageSource } from "../src/ai/web-source.js";
import { fakeFetch, json } from "./helpers/fake-fetch.js";

const OPENVERSE = "https://api.openverse.org/v1/images/";
const COMMONS = "https://commons.wikimedia.org/w/api.php";

const openverseReply = json({
  results: [
    {
      id: "a1",
      title: "Red apple",
      thumbnail: "https://api.openverse.org/v1/images/a1/thumb/",
      foreign_landing_url: "https://www.flickr.com/photos/x/1",
      license: "by",
      license_version: "2.0",
      creator: "Jane",
      attribution: '"Red apple" by Jane is licensed under CC BY 2.0.',
    },
    {
      id: "a2",
      title: "Apple NC",
      thumbnail: "https://api.openverse.org/v1/images/a2/thumb/",
      foreign_landing_url: "https://example.org/2",
      license: "by-nc",
      license_version: "4.0",
      creator: "Joe",
      attribution: null,
    },
  ],
});

const commonsPage = (
  title: string,
  license: string,
  mime = "image/jpeg",
  artist = '<a href="/wiki/User:Ann">Ann &amp; Bo</a>',
) => ({
  title,
  imageinfo: [
    {
      thumburl: `https://upload.wikimedia.org/thumb/${title}.jpg`,
      descriptionurl: `https://commons.wikimedia.org/wiki/${title}`,
      mime,
      extmetadata: { LicenseShortName: { value: license }, Artist: { value: artist } },
    },
  ],
});

const commonsReply = json({
  query: {
    pages: {
      "1": commonsPage("File:Apple fruit.jpg", "CC BY-SA 4.0"),
      "2": commonsPage("File:Apple logo.png", "Fair use"),
      "3": commonsPage("File:Apple video.webm", "CC0", "video/webm"),
      "4": commonsPage("File:Apple ND.jpg", "CC BY-ND 2.0"),
    },
  },
});

describe("licences", () => {
  it.each([
    ["cc0", null, "CC0 1.0"],
    ["CC0", null, "CC0 1.0"],
    ["pdm", null, "Public Domain"],
    ["Public domain", null, "Public Domain"],
    ["by", "4.0", "CC BY 4.0"],
    ["by-sa", "2.0", "CC BY-SA 2.0"],
    ["CC BY 4.0", null, "CC BY 4.0"],
    ["CC BY-SA 3.0", null, "CC BY-SA 3.0"],
    ["by-nc", "4.0", null],
    ["CC BY-NC-SA 4.0", null, null],
    ["CC BY-ND 2.0", null, null],
    ["GFDL", null, null],
    ["Fair use", null, null],
    ["", null, null],
  ])("normalizeLicense accepts CC0, PD, BY, BY-SA and rejects NC, ND and GFDL: %s %s", (raw, version, expected) => {
    expect(normalizeLicense(raw, version)).toBe(expected);
  });
});

describe("web image source", () => {
  it("openverse hits carry licence, author and landing page", async () => {
    const f = fakeFetch([
      [OPENVERSE, openverseReply],
      [COMMONS, json({})],
    ]);
    const hits = await webImageSource({ fetch: f }).search("apple");
    expect(hits).toEqual([
      {
        source: "openverse",
        title: "Red apple",
        thumbUrl: "https://api.openverse.org/v1/images/a1/thumb/",
        sourceUrl: "https://www.flickr.com/photos/x/1",
        license: "CC BY 2.0",
        author: "Jane",
        attribution: '"Red apple" by Jane is licensed under CC BY 2.0.',
      },
    ]);
    const url = new URL(f.calls.find((c) => c.url.startsWith(OPENVERSE))!.url);
    expect(url.searchParams.get("q")).toBe("apple");
    expect(url.searchParams.get("license")).toBe("cc0,pdm,by,by-sa");
    expect(url.searchParams.get("page_size")).toBe("10");
  });

  it("wikimedia drops non-free and non-image files and strips HTML from the author", async () => {
    const f = fakeFetch([
      [OPENVERSE, json({ results: [] })],
      [COMMONS, commonsReply],
    ]);
    const hits = await webImageSource({ fetch: f }).search("apple");
    expect(hits).toEqual([
      {
        source: "wikimedia",
        title: "Apple fruit",
        thumbUrl: "https://upload.wikimedia.org/thumb/File:Apple fruit.jpg.jpg",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Apple fruit.jpg",
        license: "CC BY-SA 4.0",
        author: "Ann & Bo",
        attribution: "Ann & Bo, CC BY-SA 4.0, via Wikimedia Commons",
      },
    ]);
  });

  it("wikimedia and openverse requests send the descriptive User-Agent without an e-mail", async () => {
    const f = fakeFetch([
      [OPENVERSE, openverseReply],
      [COMMONS, commonsReply],
    ]);
    await webImageSource({ fetch: f }).search("apple");
    expect(f.calls).toHaveLength(2);
    for (const c of f.calls) {
      expect(c.headers.get("user-agent")).toBe(USER_AGENT);
      expect(c.headers.get("user-agent")).not.toContain("@");
    }
    expect(USER_AGENT).toBe("EnglishKidsApp (+https://github.com/r4vk/EnglishKidsApp)");
  });

  it("one failing source does not hide the other's results", async () => {
    const f = fakeFetch([
      [OPENVERSE, json({ detail: "throttled" }, 429)],
      [COMMONS, commonsReply],
    ]);
    expect((await webImageSource({ fetch: f }).search("apple")).map((h) => h.source)).toEqual(["wikimedia"]);
  });

  it("both sources failing is an AiError", async () => {
    const f = fakeFetch([[OPENVERSE, json({}, 503)]]);
    await expect(webImageSource({ fetch: f }).search("apple")).rejects.toThrow(AiError);
  });

  it("download rejects a 404, a non-image and a file over 5 MB", async () => {
    const hit = (thumbUrl: string) => ({
      source: "openverse" as const,
      title: "x",
      thumbUrl,
      sourceUrl: null,
      license: "CC0 1.0",
      author: null,
      attribution: null,
    });
    const img = (bytes: number) => new Response(new Uint8Array(bytes), { headers: { "content-type": "image/jpeg" } });
    const f = fakeFetch([
      ["https://img/ok", img(10)],
      ["https://img/404", new Response("no", { status: 404 })],
      ["https://img/html", new Response("<html>", { headers: { "content-type": "text/html" } })],
      ["https://img/big", img(5 * 1024 * 1024 + 1)],
    ]);
    const src = webImageSource({ fetch: f });
    expect((await src.download(hit("https://img/ok"))).length).toBe(10);
    await expect(src.download(hit("https://img/404"))).rejects.toThrow(AiError);
    await expect(src.download(hit("https://img/html"))).rejects.toThrow(AiError);
    await expect(src.download(hit("https://img/big"))).rejects.toThrow(AiError);
    expect(f.calls[0]!.headers.get("user-agent")).toBe(USER_AGENT);
  });
});

describe("seed image source", () => {
  it("seed source finds apple and nothing for kiwi", async () => {
    const src = seedImageSource();
    const [apple, ...rest] = await src.search("Apple");
    expect(rest).toEqual([]);
    expect(apple).toMatchObject({ source: "seed", title: "apple", license: "CC BY-SA 4.0", author: "OpenMoji" });
    expect(new TextDecoder().decode(await src.download(apple!))).toContain("<svg");
    expect(await src.search("kiwi")).toEqual([]);
  });
});
