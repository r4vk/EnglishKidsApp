import { z } from "zod";

// Admin panel API (/api/admin/*). The server validates input with these schemas, the panel parses responses.

export const AdminMe = z.object({
  email: z.string(),
  env: z.enum(["dev", "prod"]),
});
export type AdminMe = z.infer<typeof AdminMe>;

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

export const ChapterStatus = z.enum(["draft", "published", "hidden"]);
export const WordStatus = z.enum(["pending", "processing", "needs_review", "approved", "failed"]);

export const JobType = z.enum(["find_images", "generate_image", "generate_audio"]);
export type JobType = z.infer<typeof JobType>;

/** The latest job of one type for a word, unless it finished. */
export const AdminJob = z.object({
  type: JobType,
  status: z.enum(["queued", "running", "failed"]),
  error: z.string().nullable(),
});
export type AdminJob = z.infer<typeof AdminJob>;

export const AiStatus = z.object({
  provider: z.enum(["mock", "openai"]),
  spentUsd: z.number(),
  budgetUsd: z.number(),
  exhausted: z.boolean(),
  queued: z.number().int(),
  running: z.number().int(),
  failed: z.number().int(),
});
export type AiStatus = z.infer<typeof AiStatus>;

export const ChapterCreate = z.object({
  number: z.number().int().min(1).max(999),
  title: trimmed(1, 60),
});
export type ChapterCreate = z.infer<typeof ChapterCreate>;

export const ChapterUpdate = ChapterCreate.partial().extend({ coverWordId: z.number().int().nullable().optional() });
export type ChapterUpdate = z.infer<typeof ChapterUpdate>;

export const ChapterStatusChange = z.object({ status: z.enum(["published", "hidden"]) });
export type ChapterStatusChange = z.infer<typeof ChapterStatusChange>;

export const AdminCandidate = z.object({
  id: z.number().int(),
  imageUrl: z.string(),
  score: z.number(),
  reason: z.string().nullable(),
});
export type AdminCandidate = z.infer<typeof AdminCandidate>;

export const AdminWord = z.object({
  id: z.number().int(),
  chapterId: z.number().int(),
  text: z.string(),
  aiHint: z.string().nullable(),
  status: WordStatus,
  sortOrder: z.number().int(),
  imageUrl: z.string().nullable(),
  audioUrl: z.string().nullable(),
  image: z
    .object({ license: z.string().nullable(), author: z.string().nullable(), sourceUrl: z.string().nullable() })
    .nullable(),
  candidates: z.array(AdminCandidate),
  /** AI jobs still running or failed, one per type. */
  jobs: z.array(AdminJob),
});
export type AdminWord = z.infer<typeof AdminWord>;

export const AdminChapterSummary = z.object({
  id: z.number().int(),
  number: z.number().int(),
  title: z.string(),
  status: ChapterStatus,
  wordCount: z.number().int(),
  /** Words children can see: approved, with a picture and a recording. */
  visibleCount: z.number().int(),
  coverImageUrl: z.string().nullable(),
});
export type AdminChapterSummary = z.infer<typeof AdminChapterSummary>;

export const AdminChapterDetail = AdminChapterSummary.extend({
  coverWordId: z.number().int().nullable(),
  words: z.array(AdminWord),
});
export type AdminChapterDetail = z.infer<typeof AdminChapterDetail>;

export const AdminError = z.object({ error: z.string() });
export type AdminError = z.infer<typeof AdminError>;

/** An empty hint means "no hint". */
const hint = z
  .string()
  .trim()
  .max(200)
  .nullable()
  .transform((v) => (v ? v : null));

export const WordCreate = z.object({ text: trimmed(1, 40), aiHint: hint.optional() });
export type WordCreate = z.input<typeof WordCreate>;

export const WordUpdate = z.object({ text: trimmed(1, 40).optional(), aiHint: hint.optional() });
export type WordUpdate = z.input<typeof WordUpdate>;

export const WordMove = z.object({ direction: z.enum(["up", "down"]) });
export type WordMove = z.infer<typeof WordMove>;
