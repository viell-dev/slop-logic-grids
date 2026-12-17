// Vite lists the npm packages bundled into the designer. Add the project's own license, which
// covers the designer's code.
import { appendFileSync, readFileSync } from "node:fs";

const license = readFileSync("LICENSE", "utf8").trim();
appendFileSync("apps/designer/dist/licenses.md", `\n## Logic Grids\n\n${license}\n`);
