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
- `runs.json` lists version 4 puzzles with run clues in the same layout. The first three illustrate
  [ordered runs](https://github.com/viell-dev/slop-logic-grids/issues/21). _Little key_ has one
  answer, and changing only column C gives _Little key reversed_, with two, and _Little key split_,
  with none. The rest cover holes that break stretches, unclued and empty lines, both ink colors,
  fixed colors, relations, alternation, run clues with region rules in `"both"` mode, and clues that
  cannot be satisfied.
- `areas.json` lists version 5 puzzles with area clues in the same layout. It covers the [area
  clue](https://github.com/viell-dev/slop-logic-grids/issues/23) acceptance examples: a row of four
  whose 1 and 3 give one partition wherever the 3 sits, and none with A1–B1 forced open; and a three
  by three ring around a hole with 248 partitions, 4 with A1 = 3 and B1 = 2, then 1, 2 or 0 for 3, 2
  or 4 at C3, kept by a repeated 3 at A2 and ruled out by a 2 there. The rest cover clues listed out
  of order, anchors that the region search reaches late, unmarked regions, holes, numbers too large
  to fit, forced sides, region size and shape agreements and conflicts, fixed colors, relations,
  alternation and runs beside area clues in `"both"` mode, and a colors-only puzzle with an empty
  list.
- `checks.json` lists answers to check, with the expected `valid`, `invalid`, or `error` status.
  `puzzle` names an example file or contains a puzzle of any version.
- `accepted.json` lists valid puzzles of every version at the edges of the format, and
  `malformed.json` lists inputs every decoder must refuse, including mixed versions, clues for
  answer variables a mode disables, invalid region shapes, malformed run clues, and malformed or
  misplaced area clues.

Expected statuses never depend on which answers a search finds first. The TypeScript tests confirm
every `modes.json`, `shapes.json`, `runs.json`, and `areas.json` status and every check verdict of
version 2 and later by enumerating all answers independently of the engine.
