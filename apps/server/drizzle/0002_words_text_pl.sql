ALTER TABLE "words" ALTER COLUMN "text" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "words" ADD COLUMN "text_pl" text;--> statement-breakpoint
ALTER TABLE "words" ADD CONSTRAINT "words_text_or_text_pl" CHECK ("words"."text" IS NOT NULL OR "words"."text_pl" IS NOT NULL);