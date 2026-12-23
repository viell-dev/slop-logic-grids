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
          exhausted() { throw exhausted; },
          found(ptr: number, n: number) {
            const data = new Uint8Array(engine.memory.buffer, ptr, n);
            answers.push(JSON.parse(new TextDecoder().decode(data)));
          },
        };
        const engine = new WebAssembly.Instance(module, { env }).exports as Engine;
        const data = new TextEncoder().encode(JSON.stringify(conditions));
        check_time();
        const ptr = engine.reserve(data.length);
        new Uint8Array(engine.memory.buffer, ptr, data.length).set(data);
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
