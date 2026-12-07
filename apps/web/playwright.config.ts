import { defineConfig } from "@playwright/test";

/** Runs against a dev server (`pnpm dev`) on BASE_URL; the key card harness page is dev-only. */
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000", browserName: "chromium" },
  reporter: "list",
});
