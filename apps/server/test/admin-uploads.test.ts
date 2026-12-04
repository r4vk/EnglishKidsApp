import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AdminChapterDetail, AdminWord, Credit } from "@ek/shared";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client.js";
import { words } from "../src/db/schema.js";
import { adminApp } from "./helpers/admin.js";
import { useTestDb } from "./helpers/db.js";
import { makeChapter } from "./helpers/fixtures.js";

const SEED = new URL("../seed-assets/", import.meta.url);
const seedFile = (name: string) => readFile(new URL(name, SEED));

let db: Db;
let close: () => Promise<void>;
let mediaDir: string;
let t: ReturnType<typeof adminApp>;
beforeEach(async () => {
  ({ db, close } = await useTestDb());
  mediaDir = await mkdtemp(join(tmpdir(), "ek-media-"));
  t = adminApp(db, { mediaDir });
});
afterEach(async () => {
  await close();
  await rm(mediaDir, { recursive: true, force: true });
});

const upload = (path: string, file: Blob, name: string, fields: Record<string, string> = {}) => {
  const form = new FormData();
  form.append("file", file, name);
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return t.app.request(`/api/admin${path}`, { method: "POST", headers: { Origin: "http://localhost" }, body: form });
};
const blob = (bytes: Uint8Array | Buffer, type = "application/octet-stream") =>
  new Blob([new Uint8Array(bytes)], { type });
const pendingWord = async () => {
  const ch = await makeChapter(db, {
    number: 1,
    words: [{ text: "apple", image: false, audio: false, approved: false }],
  });
  return ch.words[0]!.id;
};

describe("admin uploads", () => {
  it("keeps the approval when the file cannot be stored", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "apple" }] });
    const id = ch.words[0]!.id;
    const notADir = join(mediaDir, "file");
    await writeFile(notADir, "x");
    const broken = adminApp(db, { mediaDir: notADir });
    const form = new FormData();
    form.append("file", blob(await seedFile("apple.svg"), "image/svg+xml"), "apple.svg");
    const res = await broken.app.request(`/api/admin/words/${id}/image`, {
      method: "POST",
      headers: { Origin: "http://localhost" },
      body: form,
    });
    expect(res.status).toBe(500);
    const [row] = await db.select({ status: words.status }).from(words).where(eq(words.id, id));
    expect(row?.status).toBe("approved");
  });

  it("stores an uploaded picture as webp", async () => {
    const id = await pendingWord();
    const res = await upload(`/words/${id}/image`, blob(await seedFile("apple.svg"), "image/svg+xml"), "apple.svg");
    expect(res.status).toBe(200);
    const w = AdminWord.parse(await res.json());
    expect(w.imageUrl).toMatch(/^\/media\/[a-f0-9]{64}\.webp$/);
    expect(w.status).toBe("pending"); // still no recording
    const file = join(mediaDir, w.imageUrl!.slice("/media/".length));
    const meta = await sharp(file).metadata();
    expect(meta.format).toBe("webp");
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(512);
    const served = await t.app.request(w.imageUrl!);
    expect(served.headers.get("content-type")).toBe("image/webp");
    expect(t.invalidate).toHaveBeenCalled();
  });

  it("keeps licence details for credits", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "a" }, { text: "b", image: false, approved: false }],
    });
    const b = ch.words[1]!.id;
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#f00" } })
      .png()
      .toBuffer();
    const res = await upload(`/words/${b}/image`, blob(png, "image/png"), "b.png", {
      license: "CC BY 4.0",
      author: "Ala",
      sourceUrl: "https://example.org/b",
    });
    expect(AdminWord.parse(await res.json()).image).toEqual({
      source: "upload",
      license: "CC BY 4.0",
      author: "Ala",
      sourceUrl: "https://example.org/b",
    });
    await t.json("POST", `/words/${b}/approve`);
    const credits = Credit.array().parse(await (await t.app.request("/api/credits")).json());
    expect(credits.map((c) => c.author)).toContain("Ala");
  });

  // Uploading the same picture again (e.g. for another word) must not silently drop a CC BY attribution.
  it("uploading the same picture without licence fields keeps its licence", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      words: [
        { text: "a", image: false },
        { text: "b", image: false },
      ],
    });
    const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#123" } })
      .png()
      .toBuffer();
    await upload(`/words/${ch.words[0]!.id}/image`, blob(png), "a.png", { license: "CC BY 4.0", author: "Ala" });
    const again = AdminWord.parse(await (await upload(`/words/${ch.words[1]!.id}/image`, blob(png), "b.png")).json());
    expect(again.image).toEqual({ source: "upload", license: "CC BY 4.0", author: "Ala", sourceUrl: null });
    const changed = AdminWord.parse(
      await (await upload(`/words/${ch.words[1]!.id}/image`, blob(png), "b.png", { author: "Ola" })).json(),
    );
    expect(changed.image).toEqual({ source: "upload", license: "CC BY 4.0", author: "Ola", sourceUrl: null });
  });

  it("a picture without a licence stays out of the credits", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      status: "published",
      words: [{ text: "a" }, { text: "b", image: false, approved: false }],
    });
    const b = ch.words[1]!.id;
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#0f0" } })
      .png()
      .toBuffer();
    const w = AdminWord.parse(await (await upload(`/words/${b}/image`, blob(png), "b.png", { license: " " })).json());
    expect(w.image).toEqual({ source: "upload", license: null, author: null, sourceUrl: null });
    await t.json("POST", `/words/${b}/approve`);
    const credits = Credit.array().parse(await (await t.app.request("/api/credits")).json());
    expect(credits.map((c) => c.imageUrl)).not.toContain(w.imageUrl);
  });

  it("does not enlarge a small picture", async () => {
    const id = await pendingWord();
    const png = await sharp({ create: { width: 100, height: 80, channels: 4, background: "#00f8" } })
      .png()
      .toBuffer();
    const w = AdminWord.parse(await (await upload(`/words/${id}/image`, blob(png), "x.png")).json());
    const meta = await sharp(join(mediaDir, w.imageUrl!.slice(7))).metadata();
    expect([meta.width, meta.height]).toEqual([100, 80]);
  });

  it("rejects a file that is not an image", async () => {
    const id = await pendingWord();
    const res = await upload(`/words/${id}/image`, blob(Buffer.from("<html>hi</html>"), "image/jpeg"), "cat.jpg");
    expect(res.status).toBe(415);
    expect(await res.json()).toEqual({ error: "unsupported_media" });
    expect(await readdir(mediaDir)).toEqual([]);
    expect(AdminChapterDetail.parse((await t.json("GET", "/chapters/1")).body).words[0]?.imageUrl).toBeNull();
  });

  it("rejects an upload over the limit", async () => {
    const id = await pendingWord();
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    const res = await upload(`/words/${id}/image`, blob(big, "image/png"), "big.png");
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
    const audio = await upload(`/words/${id}/audio`, blob(new Uint8Array(2 * 1024 * 1024 + 1)), "big.mp3");
    expect(audio.status).toBe(413);
    expect(await readdir(mediaDir)).toEqual([]);
  });

  it("stores an mp3 recording", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "apple", audio: false, approved: false }] });
    const id = ch.words[0]!.id;
    const mp3 = await seedFile("apple.mp3");
    const res = await upload(`/words/${id}/audio`, blob(mp3, "audio/mpeg"), "apple.mp3");
    expect(res.status).toBe(200);
    const w = AdminWord.parse(await res.json());
    expect(w.audioUrl).toMatch(/^\/media\/[a-f0-9]{64}\.mp3$/);
    expect(w.status).toBe("needs_review");
    expect(Buffer.compare(await readFile(join(mediaDir, w.audioUrl!.slice(7))), mp3)).toBe(0);
  });

  it("rejects audio that is not mp3", async () => {
    const id = await pendingWord();
    const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(40)]);
    const res = await upload(`/words/${id}/audio`, blob(wav, "audio/mpeg"), "x.mp3");
    expect(res.status).toBe(415);
    expect(await readdir(mediaDir)).toEqual([]);
  });

  it("upload on an approved word asks for review again", async () => {
    const ch = await makeChapter(db, { number: 1, words: [{ text: "apple" }] });
    const res = await upload(`/words/${ch.words[0]!.id}/audio`, blob(await seedFile("apple.mp3")), "a.mp3");
    expect(AdminWord.parse(await res.json()).status).toBe("needs_review");
  });

  it("refuses a source link that is not http(s)", async () => {
    const id = await pendingWord();
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } })
      .png()
      .toBuffer();
    const res = await upload(`/words/${id}/image`, blob(png), "x.png", { sourceUrl: "javascript:alert(1)" });
    expect(res.status).toBe(400);
    expect(await readdir(mediaDir)).toEqual([]);
  });

  it("the same file can go to two words", async () => {
    const ch = await makeChapter(db, {
      number: 1,
      words: [
        { text: "a", audio: false },
        { text: "b", audio: false },
      ],
    });
    const mp3 = await seedFile("apple.mp3");
    const [r1, r2] = [
      await upload(`/words/${ch.words[0]!.id}/audio`, blob(mp3), "a.mp3"),
      await upload(`/words/${ch.words[1]!.id}/audio`, blob(mp3), "b.mp3"),
    ];
    expect([r1.status, r2.status]).toEqual([200, 200]);
    expect(AdminWord.parse(await r1.json()).audioUrl).toBe(AdminWord.parse(await r2.json()).audioUrl);
  });

  it("a missing file or an unknown word is refused", async () => {
    const id = await pendingWord();
    const form = new FormData();
    const res = await t.app.request(`/api/admin/words/${id}/image`, {
      method: "POST",
      headers: { Origin: "http://localhost" },
      body: form,
    });
    expect(res.status).toBe(400);
    expect((await upload("/words/999/audio", blob(await seedFile("apple.mp3")), "a.mp3")).status).toBe(404);
  });
});
