# Shared test files

The TypeScript and Rust tests read these files, so a rule change is checked in both runtimes. The
format is described in [the puzzle package](../packages/puzzle/README.md).

- `multiple.json`, `unique.json`, and `none.json` are the three worked examples from the prototype
  tracker. Each is written exactly as `formatPuzzle` writes it.
- `expected.json` holds the solve response for each example. The order of solutions is not
  significant.
- `modes.json` lists version 2 puzzles covering each answer mode, relation clues, and contradictions
  between relations, alternation, and givens. Each entry has a `name`, a `puzzle`, and the solve
  `status` it must get: `none`, `unique`, or `multiple`.
- `shapes.json` lists version 3 puzzles in the same layout as `modes.json`. It covers region shapes
  alone and with region sizes, conflicting and oversized shapes, templates moved and turned within
  their grid, a chiral template and its mirror image, symmetric templates, and every answer mode.
- `checks.json` lists answers to check, with the expected `valid`, `invalid`, or `error` status.
  `puzzle` names an example file or contains a puzzle of any version.
- `accepted.json` lists valid puzzles of every version at the edges of the format, and
  `malformed.json` lists inputs every decoder must refuse, including mixed versions, clues for
  answer variables a mode disables, and invalid region shapes.

Expected statuses never depend on which answers a search finds first. The TypeScript tests confirm
every `modes.json` and `shapes.json` status and every version 2 and 3 check verdict by enumerating
all answers independently of the engine.
