// Tells how many answers a puzzle has. Usage: node scripts/prove.ts <puzzle.json> [seconds]
import { readFileSync } from "node:fs";
import { loadSolver } from "@logic-grids/solver";
import { prove, readPuzzle, translate, view } from "../src/index.ts";

const [file, seconds = "30"] = process.argv.slice(2);
const { puzzle, problems } = readPuzzle(JSON.parse(readFileSync(file!, "utf8")));
for (const { rule, path, text } of problems) console.log(`${rule === undefined ? "" : `Rule ${rule + 1}${path?.length ? ` at ${path.join("/")}` : ""}: `}${text}`);
if (!puzzle) process.exit(1);
const { conditions } = translate(puzzle);
console.log(`${conditions.bools} yes-or-no, ${conditions.ints.length} numbers, ${conditions.rules.length} conditions`);
const solver = await loadSolver(readFileSync(new URL(import.meta.resolve("@logic-grids/solver/solver.wasm"))));
const { answers, found, stopped, ms } = prove(puzzle, solver, { ms: 1000 * Number(seconds) });
console.log(`${answers}${stopped ? ` (${typeof stopped === "string" ? `out of ${stopped}` : stopped.text})` : ""} in ${ms.toFixed(0)} ms`);
for (const answer of found) console.log(view(puzzle, answer));
