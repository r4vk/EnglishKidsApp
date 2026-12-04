import { loadConfig } from "../config.js";
import { createDb } from "../db/client.js";
import { runMigrations } from "../db/migrate.js";
import { seed, seedAllowed } from "./seed.js";

const config = loadConfig(process.env);
if (!seedAllowed(config.appEnv, process.argv.slice(2))) {
  console.error("seed: refusing to add demo content to prod; pass --allow-prod if you really want it");
  process.exit(1);
}
const { db, close } = createDb(config.databaseUrl, { max: 2 });
try {
  await runMigrations(db);
  const result = await seed(db, config.mediaDir);
  console.log(`seed: inserted ${result.chapters} chapters, ${result.words} words`);
} finally {
  await close();
}
