# Puzzle document contract

`@logic-grids/puzzle` defines the portable puzzle file, the answers the engine works with, and the
messages exchanged with the WebAssembly engine. It decodes untrusted input with Effect Schema and
has no browser or Node.js dependencies. The web application re-exports it from
`apps/web/src/engine/index.ts`.

- `decodePuzzle(input)` validates parsed JSON and returns a fresh `Puzzle`, or throws an `Error`
  that lists every problem with its location, such as `- colors[0][0]: Cell 1 is a hole`.
- `formatPuzzle(puzzle)` writes the canonical file text. Decoding that text returns an equal puzzle.
- `activeCells` and `internalEdges` list a board's answer variables in answer order.
- `decodeAnswer`, `decodeRequest`, and `decodeResponse` validate the other messages' structure.
- `@logic-grids/puzzle/wasm` loads the engine module and exchanges JSON text with it.

## Puzzle files, version 1

A puzzle file is a JSON object with exactly these fields. Unknown fields are errors, so a file
cannot carry player moves, scratch marks, or solutions unnoticed.

```json
{
  "version": 1,
  "title": "Two answers: A-D open",
  "width": 3,
  "height": 2,
  "holes": [],
  "colors": [
    [0, "blue"]
  ],
  "edges": [
    [0, 3, "open"]
  ],
  "rules": { "alternate": true, "regionSize": 3 }
}
```

| Field              | Value                                                                  |
| ------------------ | ---------------------------------------------------------------------- |
| `version`          | `1`. Other versions are refused with a message naming both versions.   |
| `title`            | A string of at most 100 Unicode scalar values (characters).            |
| `width`, `height`  | Integers from 1 to 8.                                                  |
| `holes`            | Distinct cell IDs removed from the board. At least one cell must stay. |
| `colors`           | Fixed color clues `[cell, "blue" \| "yellow"]`, at most one per cell.  |
| `edges`            | Fixed edge clues `[a, b, "open" \| "border"]`, at most one per edge.   |
| `rules.alternate`  | `true` requires cells that share a side to have opposite colors.       |
| `rules.regionSize` | An integer from 1 to 64 that every region must match, or `null`.       |

### Cells and edges

Cells are numbered from 0 in row-major order: the cell in row `r` and column `c` has ID
`r * width + c`. A hole is not part of the board: it has no color, no edges, and belongs to no
region. Every other cell is active. IDs identify cells independently of how they are drawn.

An edge is the side shared by two orthogonally adjacent active cells, written as the pair of their
IDs with the lower ID first. That pair is the edge's only name, so there is one way to mention it
and two clues for one edge are an error rather than a silent conflict. A clue may only refer to
active cells, and an edge clue only to cells that share a side; a pair that wraps from the end of
one row to the start of the next does not.

Clue lists need not be sorted. The decoder keeps their order so that a file survives import and
export unchanged.

### Meaning of an answer

Every active cell's color and every internal edge's state are answer variables, including those
fixed by clues, and they remain answer variables when a rule is disabled. Two answers are distinct
when any of these variables differ.

- **Open** edges connect their two cells. A **region** is a set of active cells connected through
  open edges.
- A **border** must separate two different regions. A border between two cells that are connected
  another way is invalid, whatever the rules say.
- With `alternate`, cells sharing a side have opposite colors, across borders too.
- With a `regionSize`, every region has exactly that many cells. With `null`, regions may have any
  size.
- Every clue must match the answer.

An `Answer` lists every variable: `colors` has one `[cell, color]` per active cell and `edges` one
`[a, b, state]` per internal edge, each sorted by ascending IDs, which is the order of `activeCells`
and `internalEdges`.

## Engine messages

A request is `{ "op": "solve", "puzzle": Puzzle, "limit"?: n }` or
`{ "op": "check", "puzzle": Puzzle, "answer": Answer }`. `limit` is a node budget from 1 to 2^53 -
1; without it the engine uses its default budget. Responses:

| Request | Status         | Other fields                                                    |
| ------- | -------------- | --------------------------------------------------------------- |
| solve   | `none`         | `solutions: []`: the search proved there is no answer.          |
| solve   | `unique`       | `solutions` holds the one answer.                               |
| solve   | `multiple`     | `solutions` holds two distinct answers.                         |
| solve   | `inconclusive` | The budget ran out; `solutions` holds none or one answer found. |
| check   | `valid`        | None.                                                           |
| check   | `invalid`      | `message` explains which rule or clue the answer breaks.        |
| either  | `error`        | `message` explains why the request is malformed.                |

The order of `multiple` solutions is not significant. An answer that does not match the puzzle's
variables, for example one that is incomplete, unsorted, or colors a hole, makes the check request
malformed (`error`); a complete answer that breaks a rule or clue is `invalid`.

## Engine module

The WebAssembly module has no imports and exports `memory`, `alloc(len) -> ptr`,
`run(ptr, len) -> ptr`, and `result_len() -> len`. The host writes a UTF-8 JSON request into the
buffer that `alloc` returns, calls `run`, and reads `result_len()` bytes of JSON from the returned
address. `alloc` returns 0 for a size it refuses; `instantiateEngine` turns that into an `error`
response. A search cannot be interrupted, so the browser runs it in a worker and terminates the
worker to cancel.

## Numeric input

Both decoders accept whole numbers written with a zero fraction or exponent, such as `2.0` or `2e0`.
Files written by `formatPuzzle` use the integer spelling.

## Tests

`npm test` from the repository root builds the engine and runs this package's tests:
`test/schema.test.ts` covers decoding, diagnostics, and round trips of the shared files in
`fixtures/`, and `test/wasm-parity.test.ts` runs the same files through the WebAssembly module in
Node.js. The Rust tests read the same files, which keeps the native and WebAssembly results tied to
one set of expectations.
