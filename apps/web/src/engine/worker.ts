import { instantiateEngine, type WasmEngine } from "@logic-grids/puzzle/wasm";
// `npm run build:wasm` produces this file; Vite copies it into the build as a hashed asset.
import wasmUrl from "../../../../target/wasm32-unknown-unknown/release/puzzle_wasm.wasm?url";
import type { WorkerReply, WorkerRequest } from "./protocol.ts";

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerReply): void;
}

const scope = self as unknown as WorkerScope;

async function loadEngine(): Promise<WasmEngine> {
  const response = await fetch(wasmUrl);
  if (!response.ok) {
    throw new Error(`Could not load the puzzle engine (HTTP ${response.status} for ${response.url})`);
  }
  return instantiateEngine(await response.arrayBuffer());
}

let engine: Promise<WasmEngine> | undefined;

scope.onmessage = async ({ data: { id, json } }) => {
  try {
    engine ??= loadEngine();
    const output = (await engine).call(json);
    scope.postMessage({ id, ok: true, json: output });
  } catch (error) {
    // A failed load or a trap leaves nothing reusable: the caller discards this worker.
    const message = error instanceof Error ? error.message : String(error);
    scope.postMessage({ id, ok: false, message: `The puzzle engine failed: ${message}` });
  }
};
