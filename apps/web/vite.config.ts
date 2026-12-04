import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  resolve: { conditions: ["source"] },
  server: {
    port: 5173,
    proxy: { "/api": api, "/media": api, "/healthz": api },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // The admin chunk gets a fixed prefix so the service worker can leave it out of the children's precache.
        chunkFileNames: (c) => (c.name === "AdminApp" ? "assets/admin-[hash].js" : "assets/[name]-[hash].js"),
        assetFileNames: (a) =>
          (a.names ?? []).some((n) => n.startsWith("AdminApp"))
            ? "assets/admin-[hash][extname]"
            : "assets/[name]-[hash][extname]",
      },
    },
  },
});
