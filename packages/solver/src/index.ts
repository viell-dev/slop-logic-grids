import { pack } from "./pack.ts";
import type { Conditions } from "./conditions.ts";
export type * from "./conditions.ts";

export type Answer = { bools: string; ints: number[] };
export type Outcome = {
  answers: Answer[];
  stopped: null | "time" | "memory";
  ms: number;
};
export type Solver = {
  solve(conditions: Conditions, limit: { ms: number }): Outcome;
};

type Engine = {
  memory: WebAssembly.Memory;
  reserve(n: number): number;
  search(ptr: number, n: number): void;
};

export async function loadSolver(wasm: BufferSource | WebAssembly.Module): Promise<Solver> {
  const module = wasm instanceof WebAssembly.Module ? wasm : await WebAssembly.compile(wasm);
  return {
    solve(conditions, { ms }) {
      const start = performance.now();
      if (!Number.isFinite(ms) || ms < 0) throw new RangeError("Invalid time limit");
      const answers: Answer[] = [];
      const timeout = Symbol();
      const exhausted = Symbol();
      let stopped: Outcome["stopped"] = null;
      function check_time() {
        if (performance.now() - start >= ms) throw timeout;
      }
      try {
        check_time();
        const env = {
          check_time,
          exhausted(): never { throw exhausted; },
          found(ptr: number, n: number, values: number, count: number) {
            const data = new Uint8Array(engine.memory.buffer, ptr, n);
            const ints = Array.from(new Int32Array(engine.memory.buffer, values, count));
            answers.push({ bools: new TextDecoder().decode(data), ints });
          },
        };
        const engine = new WebAssembly.Instance(module, { env }).exports as Engine;
        const data = pack(conditions, check_time, env.exhausted);
        check_time();
        const ptr = engine.reserve(data.length);
        new Int32Array(engine.memory.buffer, ptr, data.length).set(data);
        engine.search(ptr, data.length);
        check_time();
      } catch (error) {
        if (error === timeout) stopped = "time";
        else if (error === exhausted) stopped = "memory";
        else throw error;
      }
      return { answers, stopped, ms: performance.now() - start };
    },
  };
}
