import { readFileSync } from "node:fs";
import { loadSolver } from "@logic-grids/solver";

export const solver = await loadSolver(readFileSync(new URL("../../solver/dist/solver.wasm", import.meta.url)));
