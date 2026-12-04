import { sql } from "drizzle-orm";
import { check, integer, numeric, pgEnum, pgTable, real, serial, text, timestamp } from "drizzle-orm/pg-core";

export const chapterStatus = pgEnum("chapter_status", ["draft", "published", "hidden"]);
export const wordStatus = pgEnum("word_status", ["pending", "processing", "needs_review", "approved", "failed"]);
export const assetKind = pgEnum("asset_kind", ["image", "audio"]);
export const assetSource = pgEnum("asset_source", ["openverse", "wikimedia", "generated", "upload", "tts", "seed"]);
export const jobStatus = pgEnum("job_status", ["queued", "running", "done", "failed"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const chapters = pgTable("chapters", {
  id: serial("id").primaryKey(),
  number: integer("number").notNull().unique(),
  title: text("title").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  status: chapterStatus("status").notNull().default("draft"),
  // Plain column (no FK) to avoid a chapters <-> words cycle; validated in queries.
  coverWordId: integer("cover_word_id"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const assets = pgTable("assets", {
  id: serial("id").primaryKey(),
  kind: assetKind("kind").notNull(),
  source: assetSource("source").notNull(),
  fileName: text("file_name").notNull().unique(),
  mime: text("mime").notNull(),
  width: integer("width"),
  height: integer("height"),
  license: text("license"),
  author: text("author"),
  sourceUrl: text("source_url"),
  attributionText: text("attribution_text"),
  createdAt: createdAt(),
});

export const words = pgTable(
  "words",
  {
    id: serial("id").primaryKey(),
    chapterId: integer("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    /** The English word children learn. Null until the AI has translated a word typed in Polish. */
    text: text("text"),
    /** The Polish word; shown only in the admin panel. */
    textPl: text("text_pl"),
    aiHint: text("ai_hint"),
    status: wordStatus("status").notNull().default("pending"),
    imageAssetId: integer("image_asset_id").references(() => assets.id),
    audioAssetId: integer("audio_asset_id").references(() => assets.id),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("words_text_or_text_pl", sql`${t.text} IS NOT NULL OR ${t.textPl} IS NOT NULL`)],
);

export const candidates = pgTable("candidates", {
  id: serial("id").primaryKey(),
  wordId: integer("word_id")
    .notNull()
    .references(() => words.id, { onDelete: "cascade" }),
  assetId: integer("asset_id")
    .notNull()
    .references(() => assets.id),
  score: real("score").notNull(),
  reason: text("reason"),
  rank: integer("rank").notNull(),
});

export const jobs = pgTable("jobs", {
  id: serial("id").primaryKey(),
  type: text("type").notNull(),
  // Set null, not cascade: a deleted word's jobs keep their cost in the monthly budget.
  wordId: integer("word_id").references(() => words.id, { onDelete: "set null" }),
  status: jobStatus("status").notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
  error: text("error"),
  costUsd: numeric("cost_usd", { precision: 10, scale: 4 }).notNull().default("0"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
