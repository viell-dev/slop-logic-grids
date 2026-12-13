# Puzzle document contract

`@logic-grids/puzzle` defines the portable puzzle file, the answers the engine works with, and the
messages exchanged with the WebAssembly engine. It decodes untrusted input with Effect Schema and
has no browser or Node.js dependencies. The web application re-exports it from
`apps/web/src/engine/index.ts`.

- `decodePuzzle(input)` validates parsed JSON of either supported version and returns a fresh
  `Puzzle` of the same version, or throws an `Error` that lists every problem with its location,
  such as `- colors[0][0]: Cell 1 is a hole`.
- `formatPuzzle(puzzle)` writes the canonical file text of the puzzle's own version. Decoding that
  text returns an equal puzzle.
- `Puzzle` is the union `PuzzleV1 | PuzzleV2`, distinguished by `version`. `answerModeOf` and
  `relationsOf` read the answer mode and relation clues of either version.
- `activeCells` and `internalEdges` list a board's active cells and shared sides in answer order.
  They describe the board's geometry whatever the answer mode; an answer lists only the kinds of
  variables its mode enables.
- `decodeAnswer`, `decodeRequest`, and `decodeResponse` validate the other messages' structure.
- `@logic-grids/puzzle/wasm` loads the engine module and exchanges JSON text with it.

## Puzzle files

Logic Grids reads versions 1 and 2. A file whose `version` is anything else is refused with a
message naming the supported versions. Version 2 adds an answer mode and color relation clues;
reading a version 1 file never changes its meaning or its canonical text.

### Version 1

A version 1 puzzle file is a JSON object with exactly these fields. Unknown fields, including the
version 2 fields, are errors, so a file cannot carry player moves, scratch marks, or solutions
unnoticed.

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
| `version`          | `1`.                                                                   |
| `title`            | A string of at most 100 Unicode scalar values (characters).            |
| `width`, `height`  | Integers from 1 to 8.                                                  |
| `holes`            | Distinct cell IDs removed from the board. At least one cell must stay. |
| `colors`           | Fixed color clues `[cell, "blue" \| "yellow"]`, at most one per cell.  |
| `edges`            | Fixed edge clues `[a, b, "open" \| "border"]`, at most one per edge.   |
| `rules.alternate`  | `true` requires cells that share a side to have opposite colors.       |
| `rules.regionSize` | An integer from 1 to 64 that every region must match, or `null`.       |

### Version 2

A version 2 puzzle file has every version 1 field with `version` set to `2`. Two additional fields
are required.

| Field        | Value                                                                       |
| ------------ | --------------------------------------------------------------------------- |
| `answerMode` | `"colors"`, `"borders"`, or `"both"` determines what players solve.         |
| `relations`  | Color relation clues `[a, b, "same" \| "different"]`, at most one per side. |

```json
{
  "version": 2,
  "title": "Row of three",
  "width": 3,
  "height": 1,
  "answerMode": "colors",
  "holes": [],
  "colors": [
    [0, "blue"]
  ],
  "edges": [],
  "relations": [
    [0, 1, "same"],
    [1, 2, "different"]
  ],
  "rules": { "alternate": false, "regionSize": null }
}
```

A relation clue requires the two cells on a shared side to have the same or different colors. It
applies across borders too. For example, a puzzle can require two cells in different regions to have
the same color.

The answer mode determines which clues and rules a puzzle may use.

- In `"colors"` mode, cell colors are the only answer variables. `edges` must be empty and
  `rules.regionSize` must be `null`.
- In `"borders"` mode, edge states are the only answer variables. `colors` and `relations` must be
  empty and `rules.alternate` must be `false`.
- In `"both"` mode, colors and edge states are answer variables, as in version 1.

These checks only reject clues for variables that do not exist. Clues and rules that contradict each
other, such as a same-color relation with alternation or with two different given colors, make a
valid puzzle with no solution.

### Cells and edges

Cells are numbered from 0 in row-major order: the cell in row `r` and column `c` has ID
`r * width + c`. A hole is not part of the board: it has no color, no edges, and belongs to no
region. Every other cell is active. IDs identify cells independently of how they are drawn.

An edge is the side shared by two orthogonally adjacent active cells. Write their IDs with the lower
ID first. A pair that wraps from the end of one row to the start of the next is invalid. The same
pair may appear once in `edges` and once in `relations`. Repeating a pair within either list is an
error, even if the clues agree.

Clue lists need not be sorted. The decoder and formatter preserve their order.

### Meaning of an answer

The answer mode decides which answer variables a puzzle has: every active cell's color when it is
`"colors"` or `"both"`, and every internal edge's state when it is `"borders"` or `"both"`. A
version 1 puzzle uses `"both"`. Variables fixed by clues remain answer variables, and they remain
answer variables when a rule is disabled. Two answers are distinct when any of these variables
differ, so a colors-only puzzle never has extra answers that differ only in borders.

- **Open** edges connect their two cells. A **region** is a set of active cells connected through
  open edges.
- A **border** must separate two different regions. A border between two cells that are connected
  another way is invalid, whatever the rules say.
- With `alternate`, cells sharing a side have opposite colors, across borders too.
- A `same` relation requires its two cells to have the same color and a `different` relation
  opposite colors, whatever the edge between them.
- With a `regionSize`, every region has exactly that many cells. With `null`, regions may have any
  size.
- Every clue must match the answer.

Region rules apply only when edge states are answer variables; a colors-only puzzle has no borders
and no region size.

An `Answer` lists every variable and always has both arrays: `colors` has one `[cell, color]` per
active cell and `edges` one `[a, b, state]` per internal edge, each sorted by ascending IDs, which
is the order of `activeCells` and `internalEdges`. The array for a kind of variable the answer mode
disables must be empty: a colors-only answer has `"edges": []` and a borders-only answer
`"colors": []`.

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
variables, for example one that is incomplete, unsorted, colors a hole, or assigns a variable the
answer mode disables, makes the check request malformed (`error`); a complete answer that breaks a
rule or clue is `invalid`.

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
`fixtures/`, and confirms the expected statuses in `fixtures/modes.json` and the version 2 check
verdicts by enumerating every answer with `test/enumerate.ts`, which shares no code with the engine.
`test/wasm-parity.test.ts` runs the same files through the WebAssembly module in Node.js. The Rust
tests read the same files, which keeps the native and WebAssembly results tied to one set of
expectations.
