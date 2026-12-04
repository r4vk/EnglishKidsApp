import {
  AdminChapterDetail,
  AdminChapterSummary,
  AdminMe,
  AdminWord,
  type ChapterCreate,
  type ChapterUpdate,
  type WordCreate,
  type WordUpdate,
} from "@ek/shared";
import { z } from "zod";

export class AdminApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
    this.name = "AdminApiError";
  }
}

export interface ImageMeta {
  license: string;
  author: string;
  sourceUrl: string;
}

const NoBody = z.undefined();

/**
 * Client for /api/admin. When the Cloudflare Access session has expired, the API answers with a redirect
 * to the login page (or HTML, or 401) instead of JSON: the panel then reloads once, so Access can log in again.
 */
export function adminApi(deps: { fetch?: typeof fetch; reload?: () => void } = {}) {
  const doFetch = deps.fetch ?? ((input, init) => fetch(input, init));
  const reload = deps.reload ?? (() => window.location.reload());
  let reloading = false;

  const expired = (status: number): never => {
    if (!reloading) {
      reloading = true;
      reload();
    }
    throw new AdminApiError(status, "session_expired");
  };

  async function call<T extends z.ZodType>(
    method: string,
    path: string,
    schema: T,
    body?: unknown,
  ): Promise<z.infer<T>> {
    const init: RequestInit = { method, credentials: "same-origin", redirect: "manual" };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers = { "Content-Type": "application/json" };
    }
    let res: Response;
    try {
      res = await doFetch(`/api/admin${path}`, init);
    } catch {
      return expired(0);
    }
    if (res.type === "opaqueredirect" || res.status === 401) return expired(res.status);
    if (res.status === 204) return schema.parse(undefined);
    if (!res.headers.get("content-type")?.includes("application/json")) return expired(res.status);
    const data: unknown = await res.json();
    if (!res.ok) {
      const code = (data as { error?: unknown } | null)?.error;
      throw new AdminApiError(res.status, typeof code === "string" ? code : "error");
    }
    return schema.parse(data);
  }

  const form = (file: File, fields: Record<string, string> = {}) => {
    const f = new FormData();
    f.append("file", file);
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    return f;
  };

  return {
    me: () => call("GET", "/me", AdminMe),
    chapters: () => call("GET", "/chapters", AdminChapterSummary.array()),
    createChapter: (body: ChapterCreate) => call("POST", "/chapters", AdminChapterSummary, body),
    chapter: (id: number) => call("GET", `/chapters/${id}`, AdminChapterDetail),
    updateChapter: (id: number, body: ChapterUpdate) => call("PATCH", `/chapters/${id}`, AdminChapterSummary, body),
    setChapterStatus: (id: number, status: "published" | "hidden") =>
      call("POST", `/chapters/${id}/status`, AdminChapterSummary, { status }),
    deleteChapter: (id: number) => call("DELETE", `/chapters/${id}`, NoBody),
    addWord: (chapterId: number, body: WordCreate) => call("POST", `/chapters/${chapterId}/words`, AdminWord, body),
    updateWord: (id: number, body: WordUpdate) => call("PATCH", `/words/${id}`, AdminWord, body),
    moveWord: (id: number, direction: "up" | "down") =>
      call("POST", `/words/${id}/move`, AdminWord.array(), { direction }),
    approveWord: (id: number) => call("POST", `/words/${id}/approve`, AdminWord),
    uploadImage: (id: number, file: File, meta: ImageMeta) =>
      call("POST", `/words/${id}/image`, AdminWord, form(file, { ...meta })),
    uploadAudio: (id: number, file: File) => call("POST", `/words/${id}/audio`, AdminWord, form(file)),
    selectCandidate: (id: number, candidateId: number) =>
      call("POST", `/words/${id}/candidates/${candidateId}/select`, AdminWord),
    deleteWord: (id: number) => call("DELETE", `/words/${id}`, NoBody),
  };
}

export type AdminApi = ReturnType<typeof adminApi>;
