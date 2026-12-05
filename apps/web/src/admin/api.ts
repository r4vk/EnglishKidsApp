import {
  AdminChapterDetail,
  AdminChapterSummary,
  AdminMe,
  AdminWord,
  AiStatus,
  type ChapterCreate,
  type ChapterUpdate,
  type WordCreate,
  type WordRowInput,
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

type KeyValue = Pick<Storage, "getItem" | "setItem">;

const RELOADED_AT = "ek.admin.reloadedAt";
const RELOAD_PAUSE_MS = 30_000;

function sessionStore(): KeyValue | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Client for /api/admin. When the Cloudflare Access session has expired, Cloudflare answers with a redirect
 * to its login page (or HTML) instead of JSON: the panel then reloads, so Access can log in again. It reloads
 * at most once per 30 s, remembered across page loads, so a setup problem cannot make the page flash forever.
 * A JSON error from the app itself (also 401) is shown, never reloaded.
 */
export function adminApi(
  deps: { fetch?: typeof fetch; reload?: () => void; storage?: KeyValue | null; now?: () => number } = {},
) {
  const doFetch = deps.fetch ?? ((input, init) => fetch(input, init));
  const reload = deps.reload ?? (() => window.location.reload());
  const storage = deps.storage === undefined ? sessionStore() : deps.storage;
  const now = deps.now ?? Date.now;
  let reloading = false;

  const expired = (status: number): never => {
    if (reloading) throw new AdminApiError(status, "session_expired");
    const last = Number(storage?.getItem(RELOADED_AT) ?? 0);
    if (now() - last < RELOAD_PAUSE_MS) throw new AdminApiError(status, "session_expired_again");
    reloading = true;
    storage?.setItem(RELOADED_AT, String(now()));
    reload();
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
    if (res.type === "opaqueredirect") return expired(res.status);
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
    /** The admin's word table, saved as one list; the AI starts on every word in the background. */
    addWords: (chapterId: number, rows: WordRowInput[]) =>
      call("POST", `/chapters/${chapterId}/words/batch`, AdminChapterDetail, { rows }),
    updateWord: (id: number, body: WordUpdate) => call("PATCH", `/words/${id}`, AdminWord, body),
    moveWord: (id: number, direction: "up" | "down") =>
      call("POST", `/words/${id}/move`, AdminWord.array(), { direction }),
    /** Moves a word added to the wrong chapter; answers with the chapter it left. */
    moveWordToChapter: (id: number, chapterId: number) =>
      call("POST", `/words/${id}/chapter`, AdminChapterDetail, { chapterId }),
    approveWord: (id: number) => call("POST", `/words/${id}/approve`, AdminWord),
    uploadImage: (id: number, file: File, meta: ImageMeta) =>
      call("POST", `/words/${id}/image`, AdminWord, form(file, { ...meta })),
    uploadAudio: (id: number, file: File) => call("POST", `/words/${id}/audio`, AdminWord, form(file)),
    selectCandidate: (id: number, candidateId: number) =>
      call("POST", `/words/${id}/candidates/${candidateId}/select`, AdminWord),
    deleteWord: (id: number) => call("DELETE", `/words/${id}`, NoBody),
    aiStatus: () => call("GET", "/ai", AiStatus),
    searchImages: (id: number) => call("POST", `/words/${id}/search-images`, AdminWord),
    generateImage: (id: number) => call("POST", `/words/${id}/generate-image`, AdminWord),
    generateAudio: (id: number) => call("POST", `/words/${id}/generate-audio`, AdminWord),
    retryWord: (id: number) => call("POST", `/words/${id}/retry`, AdminWord),
  };
}

export type AdminApi = ReturnType<typeof adminApi>;
