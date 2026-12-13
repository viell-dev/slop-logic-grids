import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative asset URLs let the static build run from any directory or URL subpath.
  base: "./",
  plugins: [vue()],
  worker: { format: "es" },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    license: { fileName: "licenses.md" },
    // Cache the schema library separately from the editor, which changes more often.
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: "effect", test: /[\\/]node_modules[\\/]effect[\\/]/ }] } },
    },
  },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
