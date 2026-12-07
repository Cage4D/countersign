import { defineConfig } from "@playwright/test";

/** Runs against a dev server (`pnpm dev`) on BASE_URL; the key card harness page is dev-only. */
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  // A browser timezone unlike any server's, so server/client date mismatches fail the hydration checks.
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000", browserName: "chromium", timezoneId: "Pacific/Chatham" },
  reporter: "list",
});
