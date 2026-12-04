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

export const JobType = z.enum(["find_images", "generate_image", "generate_audio", "translate"]);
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

export const AssetSource = z.enum(["openverse", "wikimedia", "generated", "upload", "tts", "seed"]);
export type AssetSource = z.infer<typeof AssetSource>;

/** Where a picture came from and under which licence; the panel shows it on demand (ⓘ). */
export const ImageInfo = z.object({
  source: AssetSource,
  license: z.string().nullable(),
  author: z.string().nullable(),
  sourceUrl: z.string().nullable(),
});
export type ImageInfo = z.infer<typeof ImageInfo>;

export const AdminCandidate = ImageInfo.extend({
  id: z.number().int(),
  imageUrl: z.string(),
  score: z.number(),
  reason: z.string().nullable(),
});
export type AdminCandidate = z.infer<typeof AdminCandidate>;

export const AdminWord = z.object({
  id: z.number().int(),
  chapterId: z.number().int(),
  /** English, what children learn; null until the AI has translated a word typed in Polish. */
  text: z.string().nullable(),
  /** Polish, for the admin only. */
  textPl: z.string().nullable(),
  aiHint: z.string().nullable(),
  status: WordStatus,
  sortOrder: z.number().int(),
  imageUrl: z.string().nullable(),
  audioUrl: z.string().nullable(),
  image: ImageInfo.nullable(),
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

/** A word in one language; an empty string means "not given". */
const wordText = z
  .string()
  .trim()
  .max(40)
  .transform((v) => (v ? v : undefined));

const hasSomeText = (w: { text?: string; textPl?: string }) => w.text !== undefined || w.textPl !== undefined;

export const WordCreate = z
  .object({ text: wordText.optional(), textPl: wordText.optional(), aiHint: hint.optional() })
  .refine(hasSomeText, { message: "English or Polish is required" });
export type WordCreate = z.input<typeof WordCreate>;

/** One row of the admin's word table: Polish, English or both. */
export const WordRowInput = z
  .object({ pl: wordText.optional(), en: wordText.optional() })
  .refine((r) => r.pl !== undefined || r.en !== undefined, { message: "English or Polish is required" });
export type WordRowInput = z.input<typeof WordRowInput>;

export const MAX_BATCH_ROWS = 100;
export const WordBatch = z.object({ rows: z.array(WordRowInput).min(1).max(MAX_BATCH_ROWS) });
export type WordBatch = z.input<typeof WordBatch>;

export const WordUpdate = z.object({
  text: trimmed(1, 40).optional(),
  /** Polish; an empty string removes it (allowed only while the word has English). */
  textPl: z.string().trim().max(40).optional(),
  aiHint: hint.optional(),
});
export type WordUpdate = z.input<typeof WordUpdate>;

export const ChapterApprove = z.object({ wordIds: z.array(z.number().int()).min(1).max(200) });
export type ChapterApprove = z.infer<typeof ChapterApprove>;

export const ChapterApproveResult = z.object({ approved: z.number().int(), chapter: AdminChapterDetail });
export type ChapterApproveResult = z.infer<typeof ChapterApproveResult>;

export const WordMove = z.object({ direction: z.enum(["up", "down"]) });
export type WordMove = z.infer<typeof WordMove>;
