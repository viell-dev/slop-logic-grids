import { defineConfig, devices } from "@playwright/test";
import { availableParallelism } from "node:os";

// Desktop tests for the standalone designer. They run against its production build
// (`npm run build`) served statically under a URL subpath, which checks that relative asset
// paths need no root hosting. The port and subpath differ from the reference prototype's
// configuration so both suites can run side by side.
const port = Number(process.env.DESIGNER_E2E_PORT ?? 4329);
const basePath = "/static/logic-grids-designer/";
const baseURL = `http://127.0.0.1:${port}${basePath}`;

export default defineConfig({
  testDir: "./designer-e2e",
  fullyParallel: true,
  workers: Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2))),
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "playwright-report/designer" }]]
    : "list",
  outputDir: "test-results/designer",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node e2e/static-server.mjs apps/designer/dist",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(port), BASE_PATH: basePath },
    stdout: "pipe",
    timeout: 30_000,
  },
});
