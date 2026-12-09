// End-to-end tests: a local copy of the store (wrangler dev) with a fresh database,
// an owner account and the demo catalogue, then real customer journeys in Chromium.
// Run: npm test   (first time: npx playwright install chromium)
import { defineConfig, devices } from "@playwright/test";

const PORT = 8799;
export const BASE = `http://localhost:${PORT}`;
export const SETUP_KEY = "e2e-setup-key-local-only";

export default defineConfig({
  testDir: "tests/e2e",
  // One store, one database: journeys run in order so stock and orders stay predictable.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./tests/e2e/global-setup.js",
  use: { baseURL: BASE, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // Fresh state every run: the persisted database lives in .wrangler/e2e and is wiped first.
    command: `rm -rf .wrangler/e2e && npx wrangler dev --local --port ${PORT} --persist-to .wrangler/e2e --var SETUP_KEY:${SETUP_KEY} --var REQUIRE_2FA:admin --show-interactive-dev-session=false`,
    url: `${BASE}/robots.txt`,
    timeout: 120_000,
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
