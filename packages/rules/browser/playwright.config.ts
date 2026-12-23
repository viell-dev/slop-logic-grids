import { defineConfig, devices } from "@playwright/test";

/** The three puzzles in a real browser. Everything else about the engine is tested in Node. */
export default defineConfig({
  testDir: ".",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  outputDir: "../../../test-results/rules",
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    ...(process.env.DESIGNER_EXTRA_BROWSERS ? [{ name: "firefox", use: devices["Desktop Firefox"] }] : []),
  ],
});
