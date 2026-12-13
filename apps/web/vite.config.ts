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
    // Keep the portable puzzle readers and their dependencies cacheable across UI changes.
    // These are static imports so reviewing a file never needs an extra network request.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "effect", test: /[\\/]node_modules[\\/]effect[\\/]/ },
            { name: "vue", test: /[\\/]node_modules[\\/](?:vue|@vue)[\\/]/ },
            { name: "puzzle", test: /[\\/]packages[\\/]puzzle[\\/]src[\\/]/ },
            { name: "model", test: /[\\/]apps[\\/]web[\\/]src[\\/]model[\\/]/ },
          ],
        },
      },
    },
  },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
