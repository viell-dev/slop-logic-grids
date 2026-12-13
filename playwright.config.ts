import { defineConfig, devices } from "@playwright/test";
import { availableParallelism } from "node:os";

// The tests run against the production build (`npm run build`) served statically under a URL
// subpath, which checks that the relative base, worker, and WebAssembly paths need no root hosting.
const port = Number(process.env.E2E_PORT ?? 4319);
const basePath = "/static/logic-grids/";
const baseURL = `http://127.0.0.1:${port}${basePath}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  // Concurrent file downloads and fresh browser profiles can stall context teardown at six workers.
  workers: Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2))),
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]] : "list",
  outputDir: "test-results",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "node e2e/static-server.mjs",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(port), BASE_PATH: basePath },
    stdout: "pipe",
    timeout: 30_000,
  },
});
