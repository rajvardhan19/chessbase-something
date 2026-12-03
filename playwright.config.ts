import { defineConfig } from "@playwright/test";

// Default browser is Playwright's Chromium (`npx playwright install chromium`).
// Set E2E_BROWSER_CHANNEL=chrome to use an installed Google Chrome instead.
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  forbidOnly: !!process.env.CI,
  use: { baseURL: "http://127.0.0.1:3000", channel: process.env.E2E_BROWSER_CHANNEL || undefined, trace: "retain-on-failure" },
  webServer: [
    { command: ".venv/bin/python -m uvicorn services.api.app:app --host 127.0.0.1 --port 8000", url: "http://127.0.0.1:8000/health", reuseExistingServer: !process.env.CI, timeout: 60_000, env: { HISTORY_BACKEND: process.env.HISTORY_BACKEND || "fixture" } },
    { command: "node node_modules/next/dist/bin/next dev apps/web --hostname 127.0.0.1 --port 3000", url: "http://127.0.0.1:3000", reuseExistingServer: !process.env.CI, timeout: 120_000, env: { NEXT_TELEMETRY_DISABLED: "1" } },
  ],
});
