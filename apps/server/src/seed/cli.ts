import { loadConfig } from "../config.js";
import { createDb } from "../db/client.js";
import { runMigrations } from "../db/migrate.js";
import { seed } from "./seed.js";

const config = loadConfig(process.env);
const { db, close } = createDb(config.databaseUrl, { max: 2 });
try {
  await runMigrations(db);
  const result = await seed(db, config.mediaDir);
  console.log(`seed: inserted ${result.chapters} chapters, ${result.words} words`);
} finally {
  await close();
}
