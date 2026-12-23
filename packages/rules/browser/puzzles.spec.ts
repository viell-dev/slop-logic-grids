import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "vite";
import type { run } from "./page.ts";

declare global { interface Window { rules: { run: typeof run } } }

const at = (path: string) => new URL(path, import.meta.url);
const wasm = readFileSync(at("../../solver/dist/solver.wasm"), "base64");
let script = "";

test.beforeAll(async () => {
  const [bundle] = [await build({
    configFile: false, logLevel: "silent",
    build: { write: false, lib: { entry: fileURLToPath(at("page.ts")), name: "rules", formats: ["iife"] } },
  })].flat();
  script = (bundle as { output: { code: string }[] }).output[0]!.code;
});

const PUZZLES: Record<string, string> = { "dots-and-shade": "1 2 3 - 2 - 1 3 - 3 2 1 3 1 - 2", rosettes: "4 6 2 5 2 4 1 3 5 1 5 3 6 4 2 6", campers: "" };

for (const [name, answer] of Object.entries(PUZZLES)) {
  test(`proves '${name}' in a page`, async ({ page }) => {
    const file: unknown = JSON.parse(readFileSync(at(`../puzzles/${name}.json`), "utf8"));
    await page.addScriptTag({ content: `${script}; window.rules = rules;` });
    const { answers, found } = await page.evaluate((given) => window.rules.run(given.wasm, given.file, 20_000), { wasm, file });
    expect(answers).toBe("one");
    if (answer) expect(found).toEqual([answer]);
    expect((await page.evaluate((given) => window.rules.run(given.wasm, given.file, 0), { wasm, file })).answers).toBe("unknown");
  });
}
