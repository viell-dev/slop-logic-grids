import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("dist", { recursive: true });
copyFileSync("target/wasm32-unknown-unknown/release/logic_grids_solver.wasm", "dist/solver.wasm");
copyFileSync("LICENSES.txt", "dist/LICENSES.txt");
