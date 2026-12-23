import { loadSolver } from "@logic-grids/solver";
import { prove, readPuzzle, view } from "../src/index.ts";

/** What the test calls inside of the page. The solver arrives as text, because Playwright is slow with long lists. */
export async function run(wasm: string, file: unknown, ms: number): Promise<{ answers: string; found: string[] }> {
  const solver = await loadSolver(Uint8Array.from(atob(wasm), (one) => one.charCodeAt(0)));
  const { puzzle } = readPuzzle(file);
  const { answers, found } = prove(puzzle!, solver, { ms });
  return { answers, found: found.map((answer) => view(puzzle!, answer)) };
}
