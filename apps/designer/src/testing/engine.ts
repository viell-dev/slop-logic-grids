/** The engine itself, for tests that ask it something. They are skipped where the website is built without it. */
import { readFileSync } from "node:fs";
import { startEngine } from "#engine";
import { loadEngine } from "@logic-grids/engine";

export const withEngine = startEngine !== null;
const built = () => readFileSync(new URL("../../../../packages/engine/dist/engine.wasm", import.meta.url));
export const engine = (withEngine ? await loadEngine(built()) : null)!;
