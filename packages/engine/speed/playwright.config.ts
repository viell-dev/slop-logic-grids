import { defineConfig } from "@playwright/test";
import browser from "../browser/playwright.config.ts";

/** Measures the engine in a browser. The README says how. */
export default defineConfig({
  ...browser,
  testDir: ".",
  workers: 1,
  timeout: 0,
});
