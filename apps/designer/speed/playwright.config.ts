import { defineConfig } from "@playwright/test";
import tests from "../../../playwright.config.ts";

// The same build, server and browser as the browser tests, one at a time, so that nothing else takes the processor.
export default defineConfig({
  ...tests,
  testDir: ".",
  outputDir: "../../../test-results",
  workers: 1,
  reporter: "list",
  // Recording what happens would be measured too.
  use: { ...tests.use, trace: "off", screenshot: "off" },
});
