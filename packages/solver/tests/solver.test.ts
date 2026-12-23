import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { loadSolver, type Conditions } from "../src/index.ts";
import { enumerate, models, show } from "./enumerate.ts";

const bytes = readFileSync(new URL("../dist/solver.wasm", import.meta.url));
const solver = await loadSolver(bytes);
const empty: Conditions = { bools: 0, ints: [], rules: [], show: [] };
const limit = { ms: 5000 };

test("every complete verdict and every witness matches enumeration", () => {
  for (const model of models()) {
    const { valid, count } = enumerate(model);
    const { answers, stopped } = solver.solve(model, limit);
    expect(stopped).toBeNull();
    expect(answers).toHaveLength(count);
    expect(new Set(answers.map((a) => show(model, a))).size).toBe(count);
    for (const answer of answers) expect(valid.has(JSON.stringify(answer))).toBe(true);
  }
}, 15000);

test("only visible bits distinguish answers", async () => {
  const other = await loadSolver(await WebAssembly.compile(bytes));
  expect(other.solve(empty, limit).answers).toEqual([{ bools: "", ints: [] }]);
  const model: Conditions = { ...empty, bools: 2, ints: [[-5, 5]] };
  expect(other.solve(model, limit).answers).toHaveLength(1);
  expect(other.solve({ ...model, show: [2] }, limit).answers).toHaveLength(2);
});

test("a timeout at each clock read cannot turn an incomplete search into a proof", () => {
  const model: Conditions = { ...empty, bools: 5, show: [1, 2, 3, 4, 5],
    rules: [["connected", [1, 2, 3, 4], [[0, 1], [1, 2], [2, 3]]], ["or", [1, 3]]] };
  const expected = enumerate(model);
  let keptFirst = false;
  const clock = vi.spyOn(performance, "now");
  try {
    for (let cutoff = 1; cutoff < 256; cutoff++) {
      let reads = 0;
      clock.mockImplementation(() => reads++ < cutoff ? 0 : 1);
      const { answers, stopped } = solver.solve(model, { ms: 1 });
      for (const a of answers) expect(expected.valid.has(JSON.stringify(a))).toBe(true);
      if (stopped === null) {
        expect(answers).toHaveLength(expected.count);
        expect(keptFirst).toBe(true);
        return;
      }
      expect(stopped).toBe("time");
      keptFirst ||= answers.length === 1;
    }
    throw new Error("never reached completion");
  } finally {
    clock.mockRestore();
  }
});

test("tiny real deadlines cover packing, compilation and search", () => {
  const model: Conditions = { ...empty, bools: 1, show: [1], ints: [[0, 5_000_000]] };
  for (let i = 0; i < 50; i++) {
    const outcome = solver.solve(model, { ms: i / 30 });
    expect(outcome.stopped).toBe("time");
    expect(outcome.ms).toBeLessThan(250);
  }
  expect(solver.solve(empty, limit).stopped).toBeNull();
});

test("signed extremes stay exact even when products cancel beyond 64 bits", () => {
  const min = -(2 ** 31);
  const max = 2 ** 31 - 1;
  const model: Conditions = { ...empty, ints: [[min, min], [max, max]],
    rules: [["sum", [], [[min, 0], [min, 0], [min, 0], [min, 1], [min, 1], [min, 1]], ">=", 0, 0]] };
  expect(solver.solve(model, limit).answers).toHaveLength(1);
  expect(solver.solve({ ...empty, ints: [[min, max]] }, limit).stopped).toBe("memory");
});

test("refuse malformed data before calling the solver", () => {
  for (const bad of [
    { ints: [[1, 0]] }, { show: [0] }, { bools: 2 ** 31 }, { rules: [["or", [0]]] },
    { rules: [["count", [], "=", 3.2, 0]] }, { rules: [["count", [], "?", 1, 0]] },
    { rules: [["different", [0]]] }, { rules: [["areas", 2, [], [null]]] },
    { rules: [["machine", [], { start: 0, next: [[1, 0]], accept: [0] }]] },
    { rules: [["connected", [], [[0, 1]]]] }, { rules: [["unknown"]] },
  ]) {
    expect(() => solver.solve({ ...empty, ...bad } as Conditions, limit)).toThrow(TypeError);
  }
});

test("the linked memory ceiling reports allocation failure without trapping", () => {
  const marker = new Error("allocation failed");
  const { reserve } = new WebAssembly.Instance(new WebAssembly.Module(bytes), {
    env: { check_time() {}, found() {}, exhausted() { throw marker; } },
  }).exports;
  // The heap starts above zero, so a full GiB cannot fit into the remaining pages.
  expect(() => (reserve as CallableFunction)(2 ** 28)).toThrow(marker);
});

test("an unrelated failure is never reported as a resource stop", () => {
  const error = new WebAssembly.RuntimeError("unexpected");
  const clock = vi.spyOn(performance, "now").mockReturnValueOnce(0).mockImplementationOnce(() => {
    throw error;
  });
  try {
    expect(() => solver.solve(empty, limit)).toThrow(error);
  } finally {
    clock.mockRestore();
  }
});
