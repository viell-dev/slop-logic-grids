import { existsSync, readFileSync } from "node:fs";
import { loadSolver } from "@logic-grids/solver";

const file = new URL("../../solver/dist/solver.wasm", import.meta.url);
if (!existsSync(file)) throw new Error("These tests need the solver. Build it with `npm run build:solver`, which takes Rust.");
export const solver = await loadSolver(readFileSync(file));
