import vue from "@vitejs/plugin-vue";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Builds the engine first, so that a website never has an older one than the code that calls it. */
const buildEngine = (): Plugin => ({
  name: "build-engine",
  buildStart() {
    try {
      execFileSync("cargo", ["--version"], { stdio: "ignore" });
    } catch {
      this.error("The engine for rules needs Rust, and there is no cargo here. Install Rust from https://rustup.rs, or leave the engine out with VITE_ENGINE=off.");
    }
    execFileSync(process.execPath, [at("../../packages/engine/build.mjs")], { stdio: "inherit" });
  },
});

// The designer is a standalone static app without a server of its own.
export default defineConfig(({ mode }) => {
  const engine = loadEnv(mode, import.meta.dirname, "VITE_").VITE_ENGINE !== "off";
  return {
    // Relative asset URLs let the static build run from any directory or URL subpath.
    base: "./",
    plugins: [vue(), ...(engine ? [buildEngine()] : [])],
    resolve: { alias: { "#engine": at(engine ? "src/engine/on.ts" : "src/engine/off.ts") } },
    worker: { format: "es" },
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
  };
});
