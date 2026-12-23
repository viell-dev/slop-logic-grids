// Compares this build of the engine with the ordinary one, on lines that `trials lines` prints.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { createInterface } from "node:readline";
import { loadEngine } from "../src/load.ts";

const engine = await loadEngine(readFileSync(new URL("../dist/engine.wasm", import.meta.url)));
let count = 0;
let wrong = 0;
for await (const line of createInterface({ input: process.stdin })) {
  const { puzzle, said } = JSON.parse(line) as { puzzle: unknown; said: unknown };
  const own = engine.prove(JSON.stringify(puzzle), { ms: Infinity });
  count += 1;
  if (isDeepStrictEqual(own, said)) continue;
  wrong += 1;
  console.log(JSON.stringify({ puzzle, said, own }));
}
console.log(`${count} puzzles, ${wrong} different`);
process.exitCode = wrong > 0 || count === 0 ? 1 : 0;
