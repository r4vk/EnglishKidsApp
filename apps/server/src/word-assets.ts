import type { AdminWord } from "@ek/shared";
import { eq } from "drizzle-orm";
import { notFound } from "./admin/http.js";
import { adminWord } from "./admin/queries.js";
import { wordStatus } from "./admin/rules.js";
import type { Db } from "./db/client.js";
import { words } from "./db/schema.js";

// Shared by the admin routes and the AI worker.

export async function wordRow(db: Db, id: number) {
  const [row] = await db.select().from(words).where(eq(words.id, id));
  if (!row) throw notFound();
  return row;
}

export async function wordOr404(db: Db, id: number): Promise<AdminWord> {
  const w = await adminWord(db, id);
  if (!w) throw notFound();
  return w;
}

/** Sets a new picture and/or recording; the admin has to look at the word again, so the approval goes. */
export async function setWordAssets(
  db: Db,
  wordId: number,
  patch: { imageAssetId?: number | null; audioAssetId?: number | null },
): Promise<AdminWord> {
  const row = await wordRow(db, wordId);
  const imageAssetId = patch.imageAssetId === undefined ? row.imageAssetId : patch.imageAssetId;
  const audioAssetId = patch.audioAssetId === undefined ? row.audioAssetId : patch.audioAssetId;
  const status = wordStatus({ hasImage: imageAssetId !== null, hasAudio: audioAssetId !== null, approved: false });
  await db.update(words).set({ imageAssetId, audioAssetId, status }).where(eq(words.id, wordId));
  return wordOr404(db, wordId);
}
