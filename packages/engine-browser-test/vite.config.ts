import { defineConfig } from "vite";

// Builds the harness page the same way as the application: relative URLs and an ES module worker.
export default defineConfig({
  base: "./",
  worker: { format: "es" },
  build: { outDir: "dist", emptyOutDir: true },
});
