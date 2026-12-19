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
    // Notices for bundled npm packages; scripts/notices.mjs appends the project license.
    license: { fileName: "licenses.md" },
  },
  test: { include: ["src/**/*.test.ts", "examples/*.test.ts"], environment: "node" },
});
