import { defineConfig, devices } from "@playwright/test";

const port = 4391;
const prefix = "/nested/engine/";

// Runs the built harness under a URL subpath to exercise the production worker and WebAssembly.
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://127.0.0.1:${port}${prefix}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node ../../e2e/static-server.mjs dist",
    env: { PORT: String(port), BASE_PATH: prefix },
    url: `http://127.0.0.1:${port}${prefix}`,
    reuseExistingServer: false,
  },
});
