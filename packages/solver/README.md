# Solver

Run `npm run build:solver` from the repository root after [setup](../../CONTRIBUTING.md#solver).
This creates `dist/solver.wasm` and its [licence notices](./LICENSES.txt). Keep them together. Run
`npm run test:solver` to rebuild and test.

```ts
import { readFileSync } from "node:fs";
import { loadSolver } from "@logic-grids/solver";

const wasm = readFileSync(new URL(import.meta.resolve("@logic-grids/solver/solver.wasm")));
const solver = await loadSolver(wasm);
const result = solver.solve(
  { bools: 2, ints: [], show: [1], rules: [["or", [1]]] },
  { ms: 1000 },
);
```

In a browser worker, pass the bytes from `await response.arrayBuffer()` or an already compiled
`WebAssembly.Module`. Loading is asynchronous. Solving is synchronous. Keep the module and call
`solve` as often as needed. Each call creates a fresh instance, including after a timeout.

## Answers and limits

Read [conditions.ts](./src/conditions.ts) for the input tuples. Boolean 1 is the first character in
`answer.bools`. Integer 0 is the first entry in `answer.ints`. A position in a graph or a state in a
machine starts at zero. For totals, include the corresponding areas condition on the same links.

Check `stopped` first. Only `null` proves a result. Zero answers means impossible, one means unique,
and two means there are at least two answers. Only Boolean variables listed in `show` distinguish
answers. In the example the second Boolean can take either value, yet the visible answer is unique.
To show an integer, include the Boolean indicators of its values in `show`.

The deadline starts at the call and includes packing and compilation. A time stop gives `"time"`.
The instance has at most 1 GiB of linear memory. A failed allocation or a model known to need more
gives `"memory"`. These stops preserve answers already delivered to the host. The JavaScript input,
transfer buffer, returned answers and compiled module live outside that limit. The clock is checked
periodically. A worker can be terminated for immediate cancellation. Invalid conditions and
unexpected traps throw.

All input numbers except elapsed time and the time budget must fit signed 32 bits. Counts and
indices are nonnegative. Boolean indices are positive. Negative literals negate them. The time
budget is a finite nonnegative number of milliseconds. Each unit of an integer range needs a Boolean
threshold, so a valid range may exceed the memory budget. Products fit 64 bits, and weighted sums
accumulate in 128 bits. The memory ceiling bounds the number of terms well below what could overflow
those accumulators.

## Inside

[pack.ts](./src/pack.ts) checks and writes integer words in one pass. [model.rs](./src/model.rs)
reads the same order. Keep the two in step. The small interface needs three imports for the clock,
allocation failure and delivering an answer. The host can abandon a search without unwinding Rust or
allocating an error message.

[encode.rs](./src/encode.rs) translates conditions to clauses and propagators. A propagator either
finds a conflict or forces a literal, giving the assignments that prove it. BatSat uses these
reasons when learning clauses. [schedule.rs](./src/schedule.rs) skips unchanged conditions between
decisions. A full check still runs before accepting an answer. A clause excluding the first visible
assignment starts the second search.

The native tests enumerate tiny models and check each deduction against its own condition in
isolation. For a count compiled over auxiliary literals, the test checks the bound directly on those
literals. The WebAssembly tests use an independent TypeScript enumerator and interrupt calls at
successive clock reads.
