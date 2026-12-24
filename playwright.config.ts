import { defineConfig, devices } from "@playwright/test";

// Set E2E_PORT when another program already uses 3100 (its answers would be tested instead).
const PORT = Number(process.env.E2E_PORT) || 3100;
// Set PW_CHROME to a Chrome binary to use an installed browser instead of Playwright's download.
const chrome = process.env.PW_CHROME ? { launchOptions: { executablePath: process.env.PW_CHROME } } : {};

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/warm-up.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], ...chrome } },
    { name: "phone", use: { ...devices["Pixel 7"], ...chrome } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: { BITEBOX_SAMPLE_DATA: "1", BITEBOX_AI_MOCK: "1" },
  },
});
