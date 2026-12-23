// Proves the puzzles of the speed list, each in its three states, and prints how long that took.
// Usage: node scripts/speed.ts [seconds for each] [part of a name]
import { readFileSync, readdirSync } from "node:fs";
import { loadSolver } from "@logic-grids/solver";
import { prove, readPuzzle, type PuzzleFile } from "../src/index.ts";

type State = { "more without": [name: string, at: number | string][]; "none with": [layer: string, place: string, value: number] };
const [seconds = "10", only = ""] = process.argv.slice(2);
const folder = new URL("../speed/", import.meta.url);
const read = <T>(name: string) => JSON.parse(readFileSync(new URL(name, folder), "utf8")) as T;
const states = read<Record<string, State>>("states.json");
const solver = await loadSolver(readFileSync(new URL(import.meta.resolve("@logic-grids/solver/solver.wasm"))));

/** The puzzle without some of its clues: an item of a set, or a printed place of a layer or mark. */
function without(file: PuzzleFile, clues: State["more without"]): PuzzleFile {
  const drop = <T>(of: Readonly<Record<string, Readonly<Record<string, T>>>> | undefined) => of && Object.fromEntries(Object.entries(of).map(([name, at]) => (
    [name, Object.fromEntries(Object.entries(at).filter(([place]) => !clues.some(([own, where]) => own === name && where === place)))])));
  const sets = file.sets && Object.fromEntries(Object.entries(file.sets).map(([name, list]) => (
    [name, list.filter((_, i) => !clues.some(([own, where]) => own === name && where === i))])));
  const marks = file.marks && Object.fromEntries(Object.entries(file.marks).map(([name, mark]) => (
    [name, Array.isArray(mark.at) ? mark : { ...mark, at: drop({ [name]: mark.at as Record<string, number> })![name]! }])));
  return { ...file, known: drop(file.known) ?? {}, ...(sets && { sets }), ...(marks && { marks }) };
}

let wrong = 0;
for (const name of readdirSync(folder).filter((file) => file.endsWith(".json") && file !== "states.json" && file.includes(only)).sort()) {
  const id = name.replace(".json", "");
  const file = read<PuzzleFile>(name);
  const [layer, place, value] = states[id]!["none with"];
  const kinds: [string, PuzzleFile][] = [
    ["one", file],
    ["more", without(file, states[id]!["more without"])],
    ["none", { ...file, known: { ...file.known, [layer]: { ...file.known?.[layer], [place]: value } } }],
  ];
  const cells = kinds.map(([right, one]) => {
    const { puzzle, problems } = readPuzzle(one);
    if (!puzzle) throw new Error(`${id}: ${problems.map(({ text }) => text).join(" ")}`);
    const { answers, ms } = prove(puzzle, solver, { ms: 1000 * Number(seconds) });
    if (answers !== right && answers !== "unknown") wrong += 1;
    return `${right} ${answers === right ? `${ms.toFixed(0)} ms` : answers === "unknown" ? "-" : `WRONG: ${answers}`}`.padEnd(16);
  });
  console.log(id.padEnd(18), ...cells);
}
if (wrong) throw new Error(`${wrong} verdicts are wrong.`);
