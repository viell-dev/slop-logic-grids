import { defineConfig, devices } from "@playwright/test";

const port = 4179;

/** What only a browser can show: the worker, and a page that keeps working. */
export default defineConfig({
  testDir: ".",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  outputDir: "../../../test-results/engine",
  use: { baseURL: `http://localhost:${port}` },
  webServer: { command: `npx vite browser --port ${port} --strictPort`, cwd: "..", port, reuseExistingServer: !process.env.CI },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
  ],
});
