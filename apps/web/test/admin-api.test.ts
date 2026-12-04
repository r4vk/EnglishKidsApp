import { afterEach, describe, expect, test, vi } from "vitest";
import { AdminApiError, adminApi } from "../src/admin/api.js";
import { isAdminPath } from "../src/admin/paths.js";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const summary = {
  id: 1,
  number: 1,
  title: "Animals",
  status: "draft",
  wordCount: 0,
  visibleCount: 0,
  coverImageUrl: null,
};

function setup(...responses: (Response | Error | object)[]) {
  const fetch = vi.fn(async () => {
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next as Response;
  });
  const reload = vi.fn();
  return { api: adminApi({ fetch, reload }), fetch, reload };
}

afterEach(() => vi.restoreAllMocks());

describe("admin api client", () => {
  test("parses responses with the shared schemas", async () => {
    const { api, fetch } = setup(json([summary]));
    expect(await api.chapters()).toEqual([summary]);
    expect(fetch).toHaveBeenCalledWith("/api/admin/chapters", expect.objectContaining({ method: "GET" }));
  });

  test("sends json bodies", async () => {
    const { api, fetch } = setup(json(summary, 201));
    await api.createChapter({ number: 1, title: "Animals" });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({ number: 1, title: "Animals" });
  });

  test("sends uploads as a form", async () => {
    const word = {
      id: 5,
      chapterId: 1,
      text: "cat",
      aiHint: null,
      status: "pending",
      sortOrder: 0,
      imageUrl: "/media/a.webp",
      audioUrl: null,
      image: { license: "CC0", author: null, sourceUrl: null },
      candidates: [],
    };
    const { api, fetch } = setup(json(word));
    await api.uploadImage(5, new File(["x"], "cat.png"), { license: "CC0", author: "", sourceUrl: "" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/admin/words/5/image");
    const form = init.body as FormData;
    expect(form.get("license")).toBe("CC0");
    expect(form.get("file")).toBeInstanceOf(File);
    expect(new Headers(init.headers).has("content-type")).toBe(false); // the browser sets the boundary
  });

  test("turns an api error into AdminApiError", async () => {
    const { api } = setup(json({ error: "number_taken" }, 409));
    const err = await api.createChapter({ number: 1, title: "x" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AdminApiError);
    expect(err).toMatchObject({ status: 409, code: "number_taken" });
  });

  test("a 204 answer has no body", async () => {
    const { api } = setup(new Response(null, { status: 204 }));
    await expect(api.deleteChapter(1)).resolves.toBeUndefined();
  });

  test("reloads the page when the admin API stops answering JSON", async () => {
    const html = new Response("<html>login</html>", { status: 200, headers: { "Content-Type": "text/html" } });
    const redirect = { type: "opaqueredirect", status: 0, ok: false, headers: new Headers() };
    const cases: (Response | Error | object)[] = [
      html,
      new TypeError("Failed to fetch"),
      json({ error: "unauthorized" }, 401),
      redirect,
    ];
    for (const answer of cases) {
      const { api, reload } = setup(answer);
      await expect(api.chapters()).rejects.toMatchObject({ code: "session_expired" });
      expect(reload).toHaveBeenCalledTimes(1);
    }
  });

  test("reloads only once for several failing calls", async () => {
    const { api, reload } = setup(new TypeError("x"), new TypeError("y"));
    await Promise.allSettled([api.chapters(), api.chapters()]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test("a 403 for someone else is shown, not reloaded", async () => {
    const { api, reload } = setup(json({ error: "forbidden" }, 403));
    await expect(api.me()).rejects.toMatchObject({ status: 403, code: "forbidden" });
    expect(reload).not.toHaveBeenCalled();
  });
});

test("isAdminPath", () => {
  for (const p of ["/admin", "/admin/", "/admin/chapters/1"]) expect(isAdminPath(p)).toBe(true);
  for (const p of ["/", "/adminx", "/credits"]) expect(isAdminPath(p)).toBe(false);
});
