/**
 * Compares many random drawings with trying every answer, in as many processes as the computer has room for, and tells how
 * many there were of each sort of mark. `npm run drawings -- 1000 5000` takes 1,000 of each sort on each kind of grid,
 * beginning with the number 5000.
 */
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";

const [each = 100, from = 0] = process.argv.slice(2).map(Number);
const processes = Math.min(Math.max(1, availableParallelism() - 1), each);
const designer = fileURLToPath(new URL("../apps/designer/", import.meta.url));
const vitest = fileURLToPath(new URL("../node_modules/vitest/vitest.mjs", import.meta.url));

/** What the test prints about each sort, for some of the numbers. */
function run(first, end) {
  const env = { ...process.env, DRAWINGS: String(end - first), DRAWINGS_FROM: String(first) };
  const child = spawn(process.execPath, [vitest, "run", "src/meaning/random.test.ts", "--disable-console-intercept", "--silent=false"], { cwd: designer, env });
  let told = "";
  child.stdout.on("data", (text) => { told += text; });
  child.stderr.on("data", (text) => { told += text; });
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", () => {
      const lines = told.split("\n").filter((line) => line.startsWith('{"kind"')).map((line) => JSON.parse(line));
      if (lines.length) resolve(lines);
      else reject(new Error(told));
    });
  });
}

const parts = Array.from({ length: processes + 1 }, (_, i) => from + Math.floor((i * each) / processes));
const all = (await Promise.all(parts.slice(1).map((end, i) => run(parts[i], end)))).flat();
const counts = ["none", "one", "more", "untold"];
const sum = (some) => {
  const [none, one, more, untold] = counts.map((count) => some.reduce((so, line) => so + line[count], 0));
  return `${none + one + more + untold} drawings: ${none} without an answer, ${one} with one, ${more} with more, ${untold} that the engine couldn't tell about`;
};
for (const [name, some] of Map.groupBy(all, ({ kind, sort }) => `${sort}, on ${kind}s`)) console.log(`${name}: ${sum(some)}`);
const wrong = all.flatMap(({ kind, sort, wrong }) => wrong.map((one) => `${sort}, on ${kind}s: ${one}`));
console.log(`\n${sum(all)}. ${wrong.length} were wrong.`);
if (wrong.length) {
  console.log(wrong.slice(0, 40).join("\n"));
  process.exitCode = 1;
}
