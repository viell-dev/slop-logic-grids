# The engine in a browser

Runs [the engine](../../docs/plans/engine.md) next to a page.

```ts
import { startEngine } from "@logic-grids/engine";

const engine = startEngine();
const proof = await engine.prove(file, { ms: 10_000 });
if ("problems" in proof) console.log(proof.problems);
else if (proof.verdict === "one") console.log("The only answer:", proof.answers[0]);
```

- `read` tells what is wrong with a file, and `say` puts its rules into plain words. `offer` lists
  the ready-made rules that can be about something in the puzzle, and the likeliest first if it gets
  an answer. `build` shows a rule as blocks, and `fill` lists what fits into one of its gaps.
  `check` tells whether an answer is right, `prove` how many answers there are, `possible` what
  stands on each place in some of them, `clash` which rules can't hold together if there are none,
  and `compare` whether two rules mean the same. `recognise` looks for a ready-made rule that means
  the same as one of the author's. `src/said.ts` describes what they say. A puzzle goes in as the
  text of its [file](../../crates/rules/FILE.md).
- `startEngine` runs it in a worker, so the page keeps working. It takes one call after another. An
  `AbortSignal` as the last argument ends a call at once.
- `possible` can take a while, so it also takes a function that hears what is known by then, several
  times a second.
- `loadEngine` runs it in the same thread, for a worker of your own or for Node.js.
- It stops at the time you give it, or at 768 megabytes. Then the verdict is `stopped`, with the
  reason.
- A mistake in the engine is thrown as an error. The next call works again.

## Building

`npm run build -w @logic-grids/engine` needs [Rust](../../CONTRIBUTING.md#engine). It puts the
WebAssembly file into `dist/`, with `LICENSES.txt`: the licenses of everything that the file
contains. Whoever passes the file on has to pass these on too. `licenses/` holds the texts that
don't come with the source of a part. Update `rust.txt` together with the version of Rust.

`npm run test:engine` tests it in Node.js, Chromium and Firefox, and compares 300 random puzzles
with the ordinary build. To compare more, for example before a new version of Rust:

```sh
target/release/trials lines 20000 1000 | node packages/engine/tests/same.ts
target/release/trials list | node packages/engine/tests/same.ts
```

The second line takes the larger puzzles that are kept in this repository. [The speed
list](../../crates/trials/speed/README.md#measuring) says how to measure them in a browser.
