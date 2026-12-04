import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Writes bytes under their content hash and returns the file name (`<sha256>.<ext>`). */
export async function storeMediaFile(mediaDir: string, bytes: Uint8Array, ext: string): Promise<string> {
  const fileName = `${createHash("sha256").update(bytes).digest("hex")}.${ext}`;
  await mkdir(mediaDir, { recursive: true });
  await writeFile(join(mediaDir, fileName), bytes);
  return fileName;
}
