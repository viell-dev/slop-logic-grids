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
- `checks.json` lists answers to check, with the expected `valid`, `invalid`, or `error` status.
  `puzzle` names an example file or contains a puzzle of either version.
- `accepted.json` lists valid puzzles of both versions at the edges of the format, and
  `malformed.json` lists inputs every decoder must refuse, including mixed versions and clues for
  answer variables a mode disables.
