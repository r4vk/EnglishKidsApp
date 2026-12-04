import { sql } from "drizzle-orm";
import { createDb, type Db } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";

export const TEST_URL = process.env.EK_TEST_DATABASE_URL ?? "postgres://ek:dev@localhost:5432/englishkids_test";
const TABLES = ["jobs", "candidates", "words", "assets", "chapters"];

/**
 * A migrated test database with every table emptied. Test files run sequentially
 * (vitest fileParallelism: false), so a shared database with TRUNCATE is enough.
 */
export async function useTestDb(): Promise<{ db: Db; close(): Promise<void> }> {
  const { db, close } = createDb(TEST_URL, { max: 4 });
  await runMigrations(db);
  await db.execute(sql.raw(`TRUNCATE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`));
  return { db, close };
}
