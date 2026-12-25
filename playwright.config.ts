import { defineConfig, devices } from "@playwright/test";
import { availableParallelism } from "node:os";

// Browser tests for the designer. They run against its production build (`npm run build`) served
// statically under a URL subpath, which checks that relative asset paths need no root hosting.
const port = Number(process.env.DESIGNER_E2E_PORT ?? 4329);
const basePath = "/static/logic-grids-designer/";
const baseURL = `http://127.0.0.1:${port}${basePath}`;

export default defineConfig({
  testDir: "./apps/designer/e2e",
  fullyParallel: true,
  workers: Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2))),
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // How long something takes isn't tested here, and a computer that has too much to do needs several times as long. What
  // never happens still fails.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]]
    : "list",
  outputDir: "test-results",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    ...(process.env.DESIGNER_EXTRA_BROWSERS ? [
      { name: "firefox", use: { ...devices["Desktop Firefox"] } },
      { name: "webkit", use: { ...devices["Desktop Safari"] } },
    ] : []),
  ],
  webServer: {
    command: "node scripts/static-server.mjs",
    cwd: import.meta.dirname,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(port), BASE_PATH: basePath },
    stdout: "pipe",
    timeout: 30_000,
  },
});
