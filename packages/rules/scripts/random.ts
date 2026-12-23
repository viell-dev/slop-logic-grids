// Compares the engine with trying every answer on many random puzzles, for a long run on several processors.
// Usage: node scripts/random.ts <first seed> <seconds> [step between seeds]
import { compare } from "../tests/tryEverything.ts";

const [first = "1", seconds = "60", step = "1"] = process.argv.slice(2);
const until = Date.now() + 1000 * Number(seconds);
const outcomes: Record<string, number> = {};
let slowest = [0, 0];
for (let seed = Number(first); Date.now() < until; seed += Number(step)) {
  const start = performance.now();
  try {
    const outcome = compare(seed);
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  } catch (error) {
    outcomes.wrong = (outcomes.wrong ?? 0) + 1;
    console.log(`${seed}: ${(error as Error).message.slice(0, 300)}`);
  }
  const ms = performance.now() - start;
  if (ms > slowest[1]!) slowest = [seed, ms];
}
console.log(JSON.stringify(outcomes), `slowest ${slowest[0]} with ${slowest[1]!.toFixed(0)} ms`);
