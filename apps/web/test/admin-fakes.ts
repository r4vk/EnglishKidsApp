import type { AdminChapterDetail, AdminChapterSummary, AdminWord, AiStatus } from "@ek/shared";
import { vi } from "vitest";
import type { AdminApi } from "../src/admin/api.js";

export const summary = (over: Partial<AdminChapterSummary> = {}): AdminChapterSummary => ({
  id: 1,
  number: 1,
  title: "Animals",
  status: "draft",
  wordCount: 0,
  visibleCount: 0,
  coverImageUrl: null,
  ...over,
});

export const word = (over: Partial<AdminWord> = {}): AdminWord => ({
  id: 10,
  chapterId: 1,
  text: "cat",
  textPl: null,
  aiHint: null,
  status: "pending",
  sortOrder: 0,
  imageUrl: null,
  audioUrl: null,
  image: null,
  candidates: [],
  jobs: [],
  ...over,
});

export const detail = (words: AdminWord[], over: Partial<AdminChapterDetail> = {}): AdminChapterDetail => ({
  ...summary({ wordCount: words.length }),
  coverWordId: null,
  words,
  ...over,
});

/** Every api method as a mock; tests override what they use. */
export function fakeApi(over: Partial<{ [K in keyof AdminApi]: AdminApi[K] }> = {}) {
  const api = {
    me: vi.fn(async () => ({ email: "dev@localhost", env: "dev" as const })),
    chapters: vi.fn(async () => [] as AdminChapterSummary[]),
    createChapter: vi.fn(async () => summary()),
    chapter: vi.fn(async () => detail([])),
    updateChapter: vi.fn(async () => summary()),
    setChapterStatus: vi.fn(async () => summary()),
    deleteChapter: vi.fn(async () => undefined),
    addWord: vi.fn(async () => word()),
    addWords: vi.fn(async () => detail([])),
    updateWord: vi.fn(async () => word()),
    moveWord: vi.fn(async () => [] as AdminWord[]),
    moveWordToChapter: vi.fn(async () => detail([])),
    approveWord: vi.fn(async () => word()),
    uploadImage: vi.fn(async () => word()),
    uploadAudio: vi.fn(async () => word()),
    selectCandidate: vi.fn(async () => word()),
    deleteWord: vi.fn(async () => undefined),
    aiStatus: vi.fn(
      async (): Promise<AiStatus> => ({
        provider: "mock",
        spentUsd: 0,
        budgetUsd: 5,
        exhausted: false,
        queued: 0,
        running: 0,
        failed: 0,
      }),
    ),
    searchImages: vi.fn(async () => word()),
    generateImage: vi.fn(async () => word()),
    generateAudio: vi.fn(async () => word()),
    retryWord: vi.fn(async () => word()),
    ...over,
  };
  return api as typeof api & AdminApi;
}
