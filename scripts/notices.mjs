// Vite lists the npm packages bundled into the designer. Add the project's own license, which
// covers the designer's code, and the licenses of what the engine is made of if it is in there.
import { appendFileSync, copyFileSync, readFileSync, readdirSync } from "node:fs";

const dist = "apps/designer/dist";
const license = readFileSync("LICENSE", "utf8").trim();
appendFileSync(`${dist}/licenses.md`, `\n## Logic Grids\n\n${license}\n`);
if (readdirSync(`${dist}/assets`).some((name) => name.endsWith(".wasm"))) {
  copyFileSync("packages/engine/dist/LICENSES.txt", `${dist}/licenses-engine.txt`);
}
