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
  build: { outDir: "dist", emptyOutDir: true },
});
