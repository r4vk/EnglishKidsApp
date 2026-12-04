import { expect, test } from "vitest";
import { contentDecision, mediaToPrune, navigationFallback, routeRequest } from "../src/sw/strategy.js";
import { bundle, chapter, word } from "./words.js";

const origin = "https://english.r4vk.org";
const get = (path: string, extra: Partial<{ method: string; mode: RequestMode; hasRange: boolean }> = {}) =>
  routeRequest({ url: origin + path, method: "GET", mode: "cors", hasRange: false, ...extra }, origin);
const hash = "a".repeat(64);

test("routes hashed assets to the shell cache", () => {
  expect(get("/assets/index-abc123.js")).toBe("shell-asset");
  expect(get("/assets/andika-latin-400.woff2")).toBe("shell-asset");
});

test("routes the content bundle network-first", () => {
  expect(get("/api/content")).toBe("content");
});

test("routes media cache-first", () => {
  expect(get(`/media/${hash}.svg`)).toBe("media");
  expect(get(`/media/${hash}.mp3`)).toBe("media");
});

test("passes through range requests, other origins and POST", () => {
  expect(get(`/media/${hash}.mp3`, { hasRange: true })).toBe("passthrough");
  expect(get("/api/content", { method: "POST" })).toBe("passthrough");
  expect(
    routeRequest({ url: "https://cdn.example.com/x.js", method: "GET", mode: "cors", hasRange: false }, origin),
  ).toBe("passthrough");
});

test("routes page loads as navigation", () => {
  expect(get("/", { mode: "navigate" })).toBe("navigation");
});

test("passes through credits, health and admin", () => {
  expect(get("/api/credits")).toBe("passthrough");
  expect(get("/healthz")).toBe("passthrough");
  expect(get("/api/admin/words")).toBe("passthrough");
});

test("prunes media no longer in the bundle", () => {
  const b = bundle(chapter(1, [word(1, "cat", "/media/a.svg"), word(2, "dog", "/media/b.svg")]));
  const cached = ["/media/a.svg", "/media/1.mp3", "/media/old.svg", "/media/old.mp3"];
  expect(mediaToPrune(cached, b)).toEqual(["/media/old.svg", "/media/old.mp3"]);
});

test("keeps chapter covers", () => {
  const b = { version: "v", chapters: [{ ...chapter(1, [word(1, "cat")]), coverImageUrl: "/media/cover.svg" }] };
  expect(mediaToPrune(["/media/cover.svg"], b)).toEqual([]);
});

// When the tunnel or the server is down Cloudflare answers itself (502/530, an HTML page): the child should
// still get the last known content and app shell, not an error screen.
test("stores a fresh JSON bundle", () => {
  expect(contentDecision(200, "application/json; charset=UTF-8")).toBe("store");
});

test("falls back to the cached bundle on a server error", () => {
  expect(contentDecision(502, "text/html")).toBe("fallback");
  expect(contentDecision(530, null)).toBe("fallback");
});

test("falls back to the cached bundle when a 200 is not JSON", () => {
  expect(contentDecision(200, "text/html; charset=UTF-8")).toBe("fallback");
});

test("passes other answers through", () => {
  expect(contentDecision(304, null)).toBe("pass");
  expect(contentDecision(404, "application/json")).toBe("pass");
});

test("navigation falls back to the cached shell only on a server error", () => {
  expect(navigationFallback(530)).toBe(true);
  expect(navigationFallback(500)).toBe(true);
  expect(navigationFallback(200)).toBe(false);
  expect(navigationFallback(404)).toBe(false);
});

// Cloudflare Access must see every admin page load (it redirects to its login); a cached shell would skip it.
test("admin navigation is never served from cache", () => {
  const nav = (path: string) =>
    routeRequest({ url: `${origin}${path}`, method: "GET", mode: "navigate", hasRange: false }, origin);
  expect(nav("/admin")).toBe("passthrough");
  expect(nav("/admin/")).toBe("passthrough");
  expect(nav("/admin/chapters/3")).toBe("passthrough");
  expect(nav("/adminx")).toBe("navigation");
  expect(nav("/")).toBe("navigation");
});
