import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type UserConfig } from "vite";

// Second build pass: bundles src/sw/sw.ts into dist/sw.js after the app build, injecting the list of shell
// files to precache. The build id changes whenever any hashed file changes, which retires the old shell cache.
export default defineConfig((): UserConfig => {
  const assetsDir = fileURLToPath(new URL("./dist/assets", import.meta.url));
  const assets = readdirSync(assetsDir)
    .filter((f) => !f.endsWith(".map") && !f.startsWith("admin-")) // children never need the admin panel
    .sort()
    .map((f) => `/assets/${f}`);
  const precache = ["/", ...assets];
  const buildId = createHash("sha256").update(precache.join("\n")).digest("hex").slice(0, 12);
  return {
    resolve: { conditions: ["source"] },
    define: { __PRECACHE__: JSON.stringify(precache), __BUILD_ID__: JSON.stringify(buildId) },
    build: {
      outDir: "dist",
      emptyOutDir: false,
      copyPublicDir: false,
      lib: { entry: "src/sw/sw.ts", formats: ["iife"], name: "ekServiceWorker", fileName: () => "sw.js" },
    },
  };
});
