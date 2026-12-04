import { defineConfig, devices } from "@playwright/test";

// Runs against an already running app with the M1 seed: `docker compose up --build` locally, the e2e job in CI.
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.EK_E2E_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "ipad", use: { ...devices["iPad (gen 7) landscape"] } },
    { name: "iphone", use: { ...devices["iPhone 13"] } },
    { name: "iphone-landscape", use: { ...devices["iPhone 13 landscape"] } },
  ],
});
