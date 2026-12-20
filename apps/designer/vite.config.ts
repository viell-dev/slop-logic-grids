import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

// The designer is a standalone static app without a server of its own.
export default defineConfig({
  // Relative asset URLs let the static build run from any directory or URL subpath.
  base: "./",
  plugins: [vue()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // One page needs nearly all of it from the start, so it stays in one piece.
    chunkSizeWarningLimit: 1000,
    // Notices for bundled npm packages; scripts/notices.mjs appends the project license.
    license: { fileName: "licenses.md" },
  },
  // The time limit is there for a test that hangs. How fast the designer works is for the speed test to measure.
  test: { include: ["src/**/*.test.ts", "examples/*.test.ts"], environment: "node", testTimeout: 30_000 },
});
