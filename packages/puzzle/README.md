# Puzzle document contract

`@logic-grids/puzzle` defines the portable puzzle file, the answers the engine works with, and the
messages exchanged with the WebAssembly engine. It decodes untrusted input with Effect Schema and
has no browser or Node.js dependencies. The web application re-exports it from
`apps/web/src/engine/index.ts`.

- `decodeDocument(input)` validates parsed JSON of any supported version and returns a fresh
  `PuzzleDocument` of the same version, or throws an `Error` that lists every problem with its
  location, such as `- colors[0][0]: Cell 1 is a hole`. `PuzzleDocument` is `Puzzle | DigitPuzzle`,
  and `isDigitPuzzle` tells them apart.
- `decodePuzzle(input)` reads only the color and region family, versions 1 to 10 and 14, and returns
  a `Puzzle`. `decodeDigitPuzzle(input)` reads only versions 11 to 13 and returns a `DigitPuzzle`.
  Each names the other family when given its version.
- `formatDocument(document)` writes the canonical file text of the document's own version, using
  `formatPuzzle` or `formatDigitPuzzle`. Decoding that text returns an equal document.
- `Puzzle` is the union of `PuzzleV1` to `PuzzleV10` and `PuzzleV14`, distinguished by `version`.
  `answerModeOf`, `relationsOf`, `regionShapeOf`, `runsOf`, `areasOf`, `differencesOf`, `shapesOf`,
  `countsOf`, `chainsOf`, and `tileRunsOf` read the answer mode, relation clues, region shape, run
  clues, area clues, size difference clues, shape clues, count clues, path conditions, and tile runs
  of any version. `PUZZLE_VERSION` is the version for new color and region puzzles, 14, and
  `DIGIT_PUZZLE_VERSION` the newest digit version, 13; `PUZZLE_VERSIONS` lists 1 to 10 and 14,
  `DIGIT_PUZZLE_VERSIONS` lists 11 to 13 and `DOCUMENT_VERSIONS` lists every version. `DigitPuzzle`
  is `DigitPuzzleV11 | DigitPuzzleV12 | DigitPuzzleV13`, `digitGroupsOf` reads a digit puzzle's
  custom groups, none before version 12, and `digitShadingOf` its `DigitShading` run clues, `null`
  before version 13. `DIGIT_SIZES`, `DIGIT_BOXES`, `MAX_DIGIT`, `MAX_DIGIT_GROUPS`, and
  `MIN_DIGIT_GROUP_CELLS` describe digit boards. `MAX_INKS`, `MAX_TILES`, `TILE_BACKGROUND`, and
  `TILE_KINDS` describe the limits and values of a tile palette. `MAX_DIMENSION`, `MAX_RUN_LENGTH`,
  and `MAX_RUNS_PER_LINE` are the version 14 limits, 25 each; `LEGACY_MAX_DIMENSION` is the side
  limit of versions 1 to 10, 8, which also keep 8 runs of at most 8 per line.
- `activeCells` and `internalEdges` list a board's active cells and shared sides in answer order,
  and `areNeighbors` tells whether two cells share a side. They describe the board's geometry
  whatever the answer mode; an answer lists only the kinds of variables its mode enables.
  `countCells` lists the cells a count clue's target counts. `allDigitGroups` lists a digit puzzle's
  rows, columns, enabled boxes and custom groups as `DigitGroup` values.
- `decodeAnswer`, `decodeRequest`, and `decodeResponse` validate the other messages' structure.
  `HINT_TECHNIQUES` and `NO_HINT_REASONS` list the values a hint response may carry, and
  `hintIssue(request, response)` explains why a hint cannot apply to the board it was requested for.
  `HINTS_UNAVAILABLE_WITH_SHADING` is the message refusing a hint on a puzzle with shading.
- `MAX_AUTHOR_HINTS`, `MAX_AUTHOR_HINT_LENGTH`, and `authorHintProblem(text)` describe the optional
  [written hints](#written-hints) of every version. `authorHintProblem` returns the decoders'
  message for a hint, or `null`, so an editor can show the same rule before saving.
- `@logic-grids/puzzle/wasm` loads the engine module and exchanges JSON text with it.

## Rule proposals

A proposal describes edits to one saved digit grid (versions 11–13). A tool can prepare it from a
local copy of the puzzle without access to the browser or its drafts. Ask the author to resolve
ambiguous requests, list any assumptions separately, and report a rule you cannot express.

Run these commands from the repository root with the project's Node.js version and dependencies. The
catalog lists the operations, supported grids, limits, and examples as JSON. The other commands read
two files each and write JSON to standard output. Errors go to standard error and return a nonzero
exit status.

```sh
node scripts/rules.mjs catalog
cd examples/rule-proposals
node ../../scripts/rules.mjs propose shading.logic-grid.json shading.plan.json > changes.json
node ../../scripts/rules.mjs review shading.logic-grid.json changes.json
```

Use the [starting grid](../../examples/rule-proposals/shading.logic-grid.json) with **Open file**,
then select `changes.json` under **Design** → **Review rule changes**. The
[plan](../../examples/rule-proposals/shading.plan.json) shades even digits and adds three clues.
After applying it, try changing column D to a run of three in the run editor. Every column has only
two even digits, so the puzzle has no solution. Undo once to restore the clue and again to undo the
whole proposal.

Each plan has a `changes` list and an `assumptions` list of plain text notes, which can be empty.
For example, the following plan links A1 with C3, shades even digits on a four-by-four grid, and
adds a single run to column D.

```json
{
  "changes": [
    { "op": "addGroup", "cells": ["A1", "C3"] },
    { "op": "shadeByDigit", "digits": [2, 4] },
    { "op": "setRun", "axis": "column", "line": "D", "runs": [2] }
  ],
  "assumptions": []
}
```

Use row numbers starting at 1 and uppercase column letters. A run list of `[]` requires all cells on
that line to stay clear. Use `null` to remove its clue. On a grid without shading, include
`shadeByDigit` in the same plan. A grid with independent shading can accept new line clues but keeps
its separate shading answer.

The [Same seat plan](../../examples/rule-proposals/offsets.plan.json) uses `samePositionInBoxes`.
The resulting groups are ordinary lists of cells. Editing or removing boxes later leaves those
groups in place. There is no ongoing relationship to the recipe.

### Library calls

- `parseRuleJson(text)` parses JSON text and rejects repeated object keys. Check file size (at most
  256 KiB) and decode as UTF-8 before calling it.
- `createRuleProposal(base, plan)` validates both inputs together. The returned object includes
  `kind: "logic-grids-rule-proposal"`, `version: 1`, the full `base`, `changes` and `assumptions`.
- `reviewRuleProposal(current, proposal)` checks the saved base against the current design,
  including the title, written hints and list order. It returns the checked `proposal`, a new
  `puzzle` and computed `summaries`. Recheck against the latest design before applying. Use
  `formatDigitPuzzle(puzzle)` to write the resulting puzzle alone.

These calls throw on invalid input. They never run a solver, execute supplied code, or publish a
file. The CLI's `review` result includes the summaries, assumptions and puzzle. Give the author the
output of `propose` for the visual review.

## Puzzle files

Logic Grids reads versions 1 to 14. A file whose `version` is anything else is refused with a
message naming the supported versions. Versions 1 to 10 and 14 form the color and region family, in
which each version extends the one before it. Version 11 is an independent digit puzzle described in
[Version 11](#version-11), version 12 adds custom groups to it, described in [Version
12](#version-12), and version 13 adds shading run clues, described in [Version 13](#version-13). The
digit versions share only the title rules with the other versions. New color and region puzzles use
[version 14](#version-14), which keeps version 10's fields on boards of up to 25 by 25. In the color
and region family, version 2 adds an answer mode and color relation clues, version 3 adds a region
shape rule, version 4 adds row and column run clues, version 5 adds area clues, version 6 adds size
difference clues, version 7 adds shape clues, version 8 adds count clues, version 9 adds path
conditions, and version 10 adds multicolor tile runs. Every version accepts optional [written
hints](#written-hints) without changing its version. Reading an older file never changes its
version, its meaning, or its canonical text.

### Version 1

A version 1 puzzle file is a JSON object with exactly these fields, and optionally the `authorHints`
that every version accepts. Unknown fields, including the version 2 fields, are errors, so a file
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
| `version`          | `1`.                                                                   |
| `title`            | A string of at most 100 Unicode scalar values (characters).            |
| `width`, `height`  | Integers from 1 to 8, or to 25 in version 14.                          |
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

### Version 3

A version 3 puzzle file has every version 2 field with `version` set to `3`. Its `rules` require one
more field, `regionShape`, which is `null` when regions may have any shape. Version 1 and 2 files
must not have it.

```json
{
  "version": 3,
  "title": "Corners",
  "width": 3,
  "height": 2,
  "answerMode": "borders",
  "holes": [],
  "colors": [],
  "edges": [
    [0, 1, "open"]
  ],
  "relations": [],
  "rules": {
    "alternate": false,
    "regionSize": null,
    "regionShape": {
      "cells": [[0, 0], [0, 1], [1, 1]],
      "transformations": "rotations"
    }
  }
}
```

A region shape is a template drawn on its own 8 by 8 grid, independent of the board, its holes, and
its cell IDs.

| Field             | Value                                                                    |
| ----------------- | ------------------------------------------------------------------------ |
| `cells`           | 1 to 64 distinct `[x, y]` cells, each coordinate an integer from 0 to 7. |
| `transformations` | `"rotations"`, the only supported value.                                 |

`x` counts columns to the right and `y` rows downward. The cells may be listed in any order and
placed anywhere in the template grid. They must connect through shared sides. Touching corners do
not connect them. A template can include an enclosed hole, such as the middle of a ring.

`"rotations"` allows translation and rotation by 0°, 90°, 180°, or 270°. A mirror image matches only
if you can also obtain it with those moves. Moving or rotating the template within its grid
therefore leaves the set of answers unchanged.

In `"colors"` mode, `rules.regionShape` must be `null`, like `rules.regionSize`. In `"borders"` and
`"both"` modes it may be set together with `rules.regionSize`, and the two rules apply
independently. The shape determines the area of its regions, so a region size different from the
number of template cells, or a template that cannot fit on the board, makes a valid puzzle with no
solution.

### Version 4

A version 4 puzzle file has every version 3 field with `version` set to `4`. Its `rules` require an
additional field, `runs`. Set it to `null` to turn the rule off. When the rule is on, the object
specifies the ink and the clue for each line. Every line may be unrestricted while an author is
still placing clues. Version 1, 2, and 3 files must omit `runs`.

```json
{
  "version": 4,
  "title": "Little key",
  "width": 5,
  "height": 5,
  "answerMode": "colors",
  "holes": [],
  "colors": [],
  "edges": [],
  "relations": [],
  "rules": {
    "alternate": false,
    "regionSize": null,
    "regionShape": null,
    "runs": {
      "ink": "blue",
      "rows": [[2], [1, 1], [2], [1], [2]],
      "columns": [[], [1, 1], [1, 3], [1, 1], [1]]
    }
  }
}
```

| Field     | Value                                                                       |
| --------- | --------------------------------------------------------------------------- |
| `ink`     | `"blue"` or `"yellow"`, the color that forms runs. The other is background. |
| `rows`    | One line clue per row, top to bottom: exactly `height` entries.             |
| `columns` | One line clue per column, left to right: exactly `width` entries.           |

A line clue is `null` when the line is unrestricted, `[]` when every active cell of the line is
background, or a list of 1 to 8 run lengths, each an integer from 1 to 8, or up to 25 lengths from 1
to 25 in [version 14](#version-14). These limits do not depend on the board, so a clue that cannot
fit its line, such as a run longer than the line, makes a valid puzzle with no solution.

A clue lists, in order, the lengths of all maximal stretches of ink along its line, reading rows
left to right and columns top to bottom. Two stretches need at least one background cell or hole
between them. A hole breaks a stretch and is never ink or background. For example, `[1, 1]` on a row
of three cells whose middle cell is a hole requires ink in both remaining cells.

`runs` must be `null` in `"borders"` mode, which has no color answers. In `"colors"` and `"both"`
modes run clues combine with fixed colors, relations, alternation, and, in `"both"` mode, region
rules and edge clues. Contradictions between them make a valid puzzle with no solution.

`formatPuzzle` writes the rules in the order `alternate`, `regionSize`, `regionShape`, `runs`. They
share one line when the region shape and runs are both `null`. Otherwise each rule has its own line,
and each list of line clues shares one line.

### Version 5

A version 5 puzzle file has every version 4 field with `version` set to `5`. One more top-level
field, `areas`, is required, even when it is empty. Version 1 to 4 files must not have it.

```json
{
  "version": 5,
  "title": "Row of four",
  "width": 4,
  "height": 1,
  "answerMode": "borders",
  "holes": [],
  "colors": [],
  "edges": [],
  "relations": [],
  "areas": [
    [0, 1],
    [3, 3]
  ],
  "rules": { "alternate": false, "regionSize": null, "regionShape": null, "runs": null }
}
```

An area clue `[cell, size]` marks an active cell with a number. The region containing that cell must
have exactly `size` active cells, counting the cell itself. Holes contribute nothing. The size is an
integer from 1 to 64 whatever the board size, so a number that cannot fit makes a valid puzzle with
no solution. Each cell may carry at most one area clue.

A region may have no numbers, one, or several, and every number must be true. Repeating a number
within a region is allowed. Neighboring regions may have the same size, even when their cells share
a color. Area clues add no other rule about how many numbers a region has or how neighboring regions
relate.

`areas` must be empty in `"colors"` mode, which has no regions. In `"borders"` and `"both"` modes
area clues combine with every other clue and rule. A cell may carry an area clue and a fixed color
together. Contradictions, such as a `regionSize` or `regionShape` that no marked region can match,
make a valid puzzle with no solution.

`formatPuzzle` writes `areas` after `relations` and before `rules`, one clue per line, in the order
the file lists them.

### Version 6

A version 6 puzzle file has every version 5 field with `version` set to `6`. One more top-level
field, `differences`, is required, even when it is empty. Version 1 to 5 files must not have it.

```json
{
  "version": 6,
  "title": "Ring differences",
  "width": 3,
  "height": 3,
  "answerMode": "borders",
  "holes": [4],
  "colors": [],
  "edges": [],
  "relations": [],
  "areas": [],
  "differences": [
    [0, 1, 0],
    [2, 5, 1],
    [3, 6, 2]
  ],
  "rules": { "alternate": false, "regionSize": null, "regionShape": null, "runs": null }
}
```

A size difference clue `[a, b, difference]` sits on the side shared by cells `a` and `b`. Take the
region containing each cell and count its active cells. The two counts must differ by exactly
`difference`, whichever is larger. Holes contribute nothing. The difference is an integer from 0 to
63 whatever the board size, so a number that cannot fit makes a valid puzzle with no solution. Each
side may carry at most one size difference clue.

- A positive difference requires two different regions, since one region has one size.
- Zero allows one region containing both cells, or two different regions of equal size. To require
  two regions, add a fixed border on the same side. To require one region, add a fixed open side.

The clue does not depend on the side's edge state, so a side may carry a fixed edge clue, a color
relation clue, and a size difference clue together. Each applies on its own. A fixed open side with
a positive difference is a valid puzzle with no answer. Colors and relations play no part in
measuring a region, and a size difference says nothing about colors.

`differences` must be empty in `"colors"` mode, which has no regions. In `"borders"` and `"both"`
modes size difference clues combine with every other clue and rule, and contradictions make a valid
puzzle with no solution.

`formatPuzzle` writes `differences` after `areas` and before `rules`, one clue per line, in the
order the file lists them. Every other line matches version 5.

### Version 7

A version 7 puzzle file has every version 6 field with `version` set to `7`. One more top-level
field, `shapes`, is required, even when it is empty. Version 1 to 6 files must not have it, not even
as an empty list.

```json
{
  "version": 7,
  "title": "Ring Ls",
  "width": 3,
  "height": 3,
  "answerMode": "borders",
  "holes": [4],
  "colors": [],
  "edges": [],
  "relations": [],
  "areas": [],
  "differences": [],
  "shapes": [
    [0, { "cells": [[0, 0], [0, 1], [1, 1]], "transformations": "rotations" }],
    [5, { "cells": [[0, 0], [0, 1], [1, 1]], "transformations": "rotations" }]
  ],
  "rules": { "alternate": false, "regionSize": null, "regionShape": null, "runs": null }
}
```

A shape clue `[cell, shape]` marks an active cell. The region containing that cell must match
`shape`, a template written exactly like a non-null `rules.regionShape` and validated the same way.
It matches by the same rule as [Version 3](#version-3): the region equals the template moved
anywhere and turned by any number of quarter turns, but not reflected unless a turn produces the
reflection. The marked cell may lie anywhere in the region, so it fixes neither the template's
origin nor its orientation. Each cell may carry at most one shape clue, and `null` is not a shape.

- Regions without a shape clue are unrestricted by it but still obey every other rule and clue.
- Several clues in one region must each match it. Clues with the same template agree; different
  templates make a valid puzzle with no answer.
- The template need not fit the board, so a template too large for its board makes a valid puzzle
  with no answer.
- Answers count partitions, not templates: different turns, orders, or choices of a matching
  template never make different answers.

Shape clues are independent of `regionShape`, `regionSize`, area clues, size difference clues, fixed
edges, and every color clue and rule. A cell may carry a fixed color, an area clue, and a shape clue
together. `shapes` must be empty in `"colors"` mode, which has no regions. In `"borders"` and
`"both"` modes shape clues combine with every other clue and rule, and contradictions make a valid
puzzle with no solution.

`formatPuzzle` writes `shapes` after `differences` and before `rules`, one clue per line, in the
order the file lists them. Each clue keeps its template on the same line, with the template's cells
in their original order. Every other line matches version 6.

### Version 8

A version 8 puzzle file has every version 7 field with `version` set to `8`. One more top-level
field, `counts`, is required, even when it is empty. Version 1 to 7 files must not have it, not even
as an empty list.

```json
{
  "version": 8,
  "title": "One crossing",
  "width": 3,
  "height": 2,
  "answerMode": "colors",
  "holes": [],
  "colors": [
    [0, "blue"]
  ],
  "edges": [],
  "relations": [
    [1, 4, "different"]
  ],
  "areas": [],
  "differences": [],
  "shapes": [],
  "counts": [
    { "color": "blue", "count": 1, "target": { "kind": "row", "index": 0 }, "display": "start" },
    { "color": "blue", "count": 1, "target": { "kind": "path", "cells": [3, 4, 1, 2, 5] }, "display": "solid" }
  ],
  "rules": { "alternate": false, "regionSize": null, "regionShape": null, "runs": null }
}
```

A count clue requires exactly `count` of its target's cells to have `color` in the answer. Each
entry is an object with exactly these fields.

| Field     | Value                                                                                |
| --------- | ------------------------------------------------------------------------------------ |
| `color`   | `"blue"` or `"yellow"`, the color to count.                                          |
| `count`   | An integer from 0 to 64, whatever the size of the target.                            |
| `target`  | `{ "kind": "row" \| "column", "index": n }` or `{ "kind": "path", "cells": [...] }`. |
| `display` | `"start"` or `"end"` for a row or column, `"solid"` or `"dashed"` for a path.        |

- A row or column `index` counts from 0, top to bottom or left to right, and must be on the board.
  The clue counts every active cell of the line and skips holes, so a line of holes has no colored
  cells. `"start"` labels the left of a row or top of a column, and `"end"` the right or bottom.
- A path lists 2 to 64 distinct active cells. Each cell must share a side with the one before it.
  The file keeps the cells in their drawn order, but reversing a path never changes which cells it
  counts.
- The display chooses where a label sits or how a path is drawn. It never changes the counted cells
  or the answer. A display that does not suit the target, such as a dashed row, is an error.

A puzzle may have up to 64 count clues. Clues may overlap, share cells, cross other clues, repeat,
agree, or contradict one another. Each counts only the final colors of its own cells, independently
of fixed sides, regions, runs, and other count clues, and a path crossing a side adds no clue to it.
A number larger than its target, or one that contradicts other clues, makes a valid puzzle with no
answer.

`counts` must be empty in `"borders"` mode, which has no color answers. In `"colors"` and `"both"`
modes count clues combine with every other clue and rule.

`formatPuzzle` writes `counts` after `shapes` and before `rules`, one clue per line, in the order
the file lists them, with fields in the order `color`, `count`, `target`, `display` and a path's
cells in their drawn order. Every other line matches version 7.

### Version 9

Version 9 retains the version 8 fields and requires a top-level `chains` array. Versions 1 to 8
reject this field even when the array is empty. In this example the statement “the color changes at
both steps” must be false. Blue, yellow, yellow works. Blue, yellow, blue fails.

```json
{
  "version": 9,
  "title": "Row of three",
  "width": 3,
  "height": 1,
  "answerMode": "colors",
  "holes": [],
  "colors": [],
  "edges": [],
  "relations": [],
  "areas": [],
  "differences": [],
  "shapes": [],
  "counts": [],
  "chains": [
    { "cells": [0, 1, 2], "steps": ["different", "different"], "join": "all", "negate": true, "display": "solid" }
  ],
  "rules": { "alternate": false, "regionSize": null, "regionShape": null, "runs": null }
}
```

A path condition compares the colors along a drawn path. Each entry is an object with exactly these
fields.

| Field     | Value                                                                       |
| --------- | --------------------------------------------------------------------------- |
| `cells`   | 2 to 64 distinct active cells in drawing order, each beside the one before. |
| `steps`   | One `"same"` or `"different"` per pair of consecutive cells, in order.      |
| `join`    | `"all"` (every step must match) or `"any"` (at least one must match).       |
| `negate`  | `true` inverts the joined result once. `false` keeps it.                    |
| `display` | `"solid"` or `"dashed"`, which only changes how the path is drawn.          |

- Step `i` compares the final colors of `cells[i]` and `cells[i + 1]`. It matches when they are
  equal for `"same"` or unequal for `"different"`. The step ignores a fixed side or a relation clue
  between the same cells, and adds no clue to them.
- The step results are joined with `join`, inverted once when `negate` is `true`, and the result
  must hold. A failed `"all"` needs at least one mismatched step, and a failed `"any"` needs every
  step to mismatch.
- The file keeps the order of `cells` and `steps`. Reversing both lists together preserves the
  meaning. Reversing only the cells can change it.
- The format accepts only the listed fields and values. Authors cannot supply executable code.

A puzzle may have up to 64 path conditions in addition to its count clues. Conditions may repeat,
contradict one another, cross, and share cells or segments with each other and with count paths.

`chains` must be empty in `"borders"` mode, which has no color answers. In `"colors"` and `"both"`
modes path conditions combine with every other clue and rule.

`formatPuzzle` writes `chains` after `counts` and before `rules`, one condition per line, in the
order the file lists them, with fields in the order `cells`, `steps`, `join`, `negate`, `display`
and the cells and steps in their drawn order. Every other line matches version 8.

### Version 10

Version 10 retains the version 9 fields and requires a top-level `tileRuns` after `chains` and
before `rules`. Versions 1 to 9 reject this field even when it is `null`. `null` keeps every version
9 rule. A tile layer replaces the two-color layer: each active cell takes one value, either a tile
from the puzzle's palette or background, and row and column clues list ordered runs of tiles. In
this example from [#18](https://github.com/viell-dev/slop-logic-grids/issues/18), the two Ws in the
top row need a gap, while A may touch B. Only `W.W` over `AB.` satisfies every clue.

```json
{
  "version": 10,
  "title": "Three by two",
  "width": 3,
  "height": 2,
  "answerMode": "colors",
  "holes": [],
  "colors": [],
  "edges": [],
  "relations": [],
  "areas": [],
  "differences": [],
  "shapes": [],
  "counts": [],
  "chains": [],
  "tileRuns": {
    "background": "#161820",
    "inks": [
      { "id": 1, "color": "#ffffff" },
      { "id": 2, "color": "#187ea8" },
      { "id": 3, "color": "#ffb54d" }
    ],
    "tiles": [
      { "id": "W", "kind": "solid", "ink": 1 },
      { "id": "A", "kind": "rising", "top": 2, "bottom": 3 },
      { "id": "B", "kind": "falling", "top": 2, "bottom": 3 }
    ],
    "fixed": [],
    "rows": [[[1, "W"], [1, "W"]], [[1, "A"], [1, "B"]]],
    "columns": [[[1, "W"], [1, "A"]], [[1, "B"]], [[1, "W"]]]
  },
  "rules": { "alternate": false, "regionSize": null, "regionShape": null, "runs": null }
}
```

A tile layer is an object with exactly these fields.

| Field        | Value                                                                             |
| ------------ | --------------------------------------------------------------------------------- |
| `background` | The background color: `#` and exactly six hexadecimal digits, in either case.     |
| `inks`       | 1 to 8 inks `{ "id", "color" }` with distinct integer IDs from 1 to 8.            |
| `tiles`      | 1 to 26 tiles with distinct IDs, each one uppercase ASCII letter from `A` to `Z`. |
| `fixed`      | `[cell, value]` pairs on distinct active cells; a value is a tile ID or `"."`.    |
| `rows`       | One clue per row, top to bottom.                                                  |
| `columns`    | One clue per column, left to right.                                               |

- A tile is `{ "id", "kind": "solid", "ink" }` or
  `{ "id", "kind": "rising" | "falling", "top", "bottom" }`, naming inks from the palette. A split
  tile needs two different inks. A `"rising"` tile (`/`) puts `top` in the upper left triangle and a
  `"falling"` tile (`\`) puts it in the upper right, with `bottom` in the opposite triangle.
  Swapping the inks or the direction gives a different tile.
- Tiles refer to inks by ID and clues, fixed values and answers refer to tiles by ID. Reordering the
  palette, or changing an ink's color consistently, changes no value and no answer. Different inks
  may share a color, so two tiles can look identical and still be different values; an editor tells
  them apart by ID. The file keeps the order of the lists and the spelling of colors.
- `"."` is background. A positive white tile, background, an undecided cell, and a hole are four
  different things. Background is not an ink and never forms a run.
- A line clue is `null` (no clue), `[]` (no tiles: every active cell is background), or 1 to 8
  `[length, tile]` runs with lengths from 1 to 8, or up to 25 runs from 1 to 25 in version 14,
  whatever the board size. The dot cannot appear in a run, and a run must name one of the puzzle's
  tiles.
- A run is a maximal stretch of one tile. Background or a hole ends it. Two runs of the same tile
  need at least one background cell or hole between them, while runs of different tiles may touch. A
  hole takes no value.
- Fixed values hold in every answer. A fixed `"."` requires background.
- Impossible clues, such as runs too long for their line or clues that contradict fixed values,
  remain valid files, so a solver can report that they have no answer.

The tile layer replaces only the two-color layer. `colors`, `relations`, `counts`, and `chains` must
be empty, `rules.alternate` must be `false`, and `rules.runs` must be `null`. Border rules and clues
keep their meaning in `"both"` mode and are independent of the tiles. A `"borders"` puzzle must use
`null`.

`formatPuzzle` writes `tileRuns` after `chains`: `null` on one line, or the background, one ink and
one tile per line in file order with fields in the order shown, one fixed value per line, and the
row and column clues each on one line. Every other line matches version 9.

### Version 11

Version 11 is a digit puzzle, such as a classic Sudoku or, without boxes, a Latin square. Every row
and column, and every box when boxes are enabled, must hold each digit from 1 to N exactly once,
where N is the board's side. This 4 by 4 example has exactly one answer, `1234 3412 4123 2341` in
row order. Without boxes it has a second, `4231 2413 3124 1342`, which repeats digits in boxes.

```json
{
  "version": 11,
  "title": "Four corners",
  "width": 4,
  "height": 4,
  "givens": [
    [1, 2],
    [5, 4],
    [6, 1],
    [9, 1],
    [10, 2],
    [14, 4]
  ],
  "rules": {
    "boxes": { "width": 2, "height": 2 }
  }
}
```

A digit puzzle is an object with exactly these fields, and optionally `authorHints`. The color and
region fields, such as `holes` or `answerMode`, are refused, and versions 1 to 10 refuse `givens`.

| Field    | Value                                                                           |
| -------- | ------------------------------------------------------------------------------- |
| `title`  | At most 100 characters and no unpaired surrogate.                               |
| `width`  | 4 or 9.                                                                         |
| `height` | Equal to `width`.                                                               |
| `givens` | `[cell, digit]` pairs on distinct cells, with digits from 1 to N, in any order. |
| `rules`  | `{ "boxes": boxes }`, where `boxes` is `{ "width", "height" }` or `null`.       |

- Boxes must be exactly 2 by 2 on a 4 by 4 board and 3 by 3 on a 9 by 9 board. `null` leaves only
  the rows and columns. A classic puzzle has boxes.
- Cells are numbered from 0 in row-major order, as in every version, so a 9 by 9 board has cells 0
  to 80. A coordinate such as C1 names column C of row 1, which is cell 2.
- Givens hold in every answer. A puzzle with repeated givens in a row, column or box is a valid file
  with no answer. Even without direct clashes, the givens can make completion impossible.
- The file keeps the order of the givens. Their order carries no meaning.
- Every cell is part of the board. The givens are the only clues in this version.

`formatDigitPuzzle` writes the fields in the order shown, one given per line. The box dimensions or
`null` occupy their own line inside `rules`.

### Version 12

Version 12 has exactly the fields of version 11 with one addition: `rules.groups`, a required list
of custom groups. The digits in a group must all differ. A group of N cells therefore holds every
digit once, while a shorter group may leave any digits out: three cells on a 4 by 4 board may hold
1, 2 and 4, and nothing requires a 3 there. Groups add to the rows, columns and optional boxes. This
4 by 4 example has exactly one answer, `1234 4312 2143 3421` in row order. Without its groups it has
six, Group 1 alone leaves two and Group 2 alone four.

```json
{
  "version": 12,
  "title": "Three and two",
  "width": 4,
  "height": 4,
  "givens": [
    [6, 1],
    [7, 2],
    [11, 3]
  ],
  "rules": {
    "boxes": { "width": 2, "height": 2 },
    "groups": [
      [5, 9, 14],
      [5, 10]
    ]
  }
}
```

| Field   | Value                                                                       |
| ------- | --------------------------------------------------------------------------- |
| `rules` | `{ "boxes": boxes, "groups": groups }`, with `boxes` exactly as version 11. |

- `groups` lists 0 to 64 groups. Each group is an array of 2 to N distinct cell IDs on the board.
  The file keeps the order of the groups and of the cells in each group, and groups are numbered
  from 1 in that order, as in a key.
- Cells need not touch, a cell may belong to several groups, and groups need not cover the board.
  Two diagonals, irregular regions or a pair of distant cells are all groups.
- Listing a group's cells in another order, repeating a whole group, or repeating a row, column or
  box as a group leaves the answers unchanged.
- A cell listed twice in one group, a group of fewer than 2 or more than N cells, a cell outside the
  board, and more than 64 groups are malformed. Versions 1 to 11 refuse `groups`, and version 12
  requires it, even when empty.
- Givens that repeat a digit within a group are a valid file with no answer, as for rows.

`formatDigitPuzzle` writes version 12 like version 11, then `groups` after `boxes`: `[]` on one
line, or one group per line in file order with its cells in file order. A version 11 file keeps its
version 11 text.

### Version 13

Version 13 has exactly the fields of version 12 with one addition: `rules.shading`, required and
either `null` or run clues for shaded cells. With `null` the puzzle is an ordinary digit puzzle and
behaves exactly like version 12. This 4 by 4 example shades a cell exactly when it holds 2 or 4. The
givens and Sudoku rules alone allow 12 grids and the run clues alone 512 boards of shaded cells, yet
together they leave one answer, `1243 4312 2134 3421` in row order. Removing any one of the three
clues leaves two answers.

```json
{
  "version": 13,
  "title": "Even picture",
  "width": 4,
  "height": 4,
  "givens": [
    [0, 1],
    [2, 4],
    [6, 1]
  ],
  "rules": {
    "boxes": { "width": 2, "height": 2 },
    "groups": [],
    "shading": {
      "rows": [null, null, [1, 1], [2]],
      "columns": [null, null, null, [2]],
      "digits": [2, 4]
    }
  }
}
```

| Field     | Value                                                                      |
| --------- | -------------------------------------------------------------------------- |
| `rules`   | `{ "boxes": boxes, "groups": groups, "shading": shading }`, in that order. |
| `shading` | `null`, or `{ "rows": lines, "columns": lines, "digits": digits }`.        |

- `rows` has one clue per row, top to bottom, and `columns` one per column, left to right: exactly N
  each. A clue is `null` for an unclued line, `[]` for a line with no shaded cell, or 1 to N run
  lengths from 1 to N, read left to right or top to bottom. Consecutive runs are separated by at
  least one unshaded cell. A clue that cannot fit its line, such as `[2, 2]` on four cells, is valid
  and leaves the puzzle without an answer.
- `digits` lists 1 to N distinct digits from 1 to N in file order, all N allowed. A cell is shaded
  exactly when its digit is one of them, so shading adds no answer variable. Any set works; even
  digits are only one example.
- `digits: null` makes shading independent of the digits: every cell has one more answer variable,
  shaded or clear, and the clues constrain only those. The Even picture clues with `digits: null`
  have 12 × 512 = 6,144 answers.
- Fewer or more than N line clues, more than N runs in a line, a run longer than N, an empty
  `digits` list, or a digit that repeats or exceeds N are malformed. Versions 11 and 12 refuse
  `shading`, and version 13 requires it and `groups`.

`formatDigitPuzzle` writes version 13 like version 12, then `shading` after `groups`: `null` on one
line, or the row clues, the column clues and the digits each on one line in file order.

### Version 14

Version 14 continues the color and region family after the digit versions. It has exactly the
version 10 fields, meaning and canonical text, with `"version": 14`, and raises only the limits that
grow with the board:

| Limit                                 | Versions 1 to 10 | Version 14 |
| ------------------------------------- | ---------------- | ---------- |
| `width`, `height`                     | 1 to 8           | 1 to 25    |
| Highest cell ID                       | 63               | 624        |
| Runs in one `rules.runs` or tile clue | 8                | 25         |
| Length of one run, two-color or tile  | 1 to 8           | 1 to 25    |

Every other limit stays as in version 10: shape templates on their own 8 by 8 grid, region sizes and
area clues up to 64, size differences up to 63, counts up to 64, paths of 2 to 64 cells, up to 64
count clues and 64 path conditions, 8 inks and 26 tiles. Cells, edges, lines and holes follow from
`width` and `height` as in every version, so the 20 by 15 board below has cells 0 to 299. Its clues
have one answer, a blue frame around a yellow interior:

```json
{
  "version": 14,
  "title": "Blue frame",
  "width": 20,
  "height": 15,
  "answerMode": "colors",
  "holes": [],
  "colors": [],
  "edges": [],
  "relations": [],
  "areas": [],
  "differences": [],
  "shapes": [],
  "counts": [],
  "chains": [],
  "tileRuns": null,
  "rules": {
    "alternate": false,
    "regionSize": null,
    "regionShape": null,
    "runs": {
      "ink": "blue",
      "rows": [[20], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [20]],
      "columns": [[15], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [15]]
    }
  }
}
```

Versions 1 to 10 keep their limits, so a version 10 file larger than 8 by 8 or with longer clues is
malformed rather than read as version 14. A version 10 puzzle within those limits reads and writes
unchanged; changing its `version` to 14 changes nothing else.

### Written hints

Any version may carry `authorHints`. The formatter writes them after `title` in the order a player
reveals them. The author may have followed a different route through the puzzle. The engine does not
verify the advice.

```json
{
  "version": 11,
  "title": "Four corners",
  "authorHints": [
    "Look at the two middle columns.",
    "Column B already has 2, 4 and 1. Which digit belongs in B4?"
  ],
  "width": 4,
  "height": 4,
  "givens": [
    [1, 2],
    [5, 4],
    [6, 1],
    [9, 1],
    [10, 2],
    [14, 4]
  ],
  "rules": {
    "boxes": { "width": 2, "height": 2 }
  }
}
```

- A puzzle without hints omits the field, and an empty list is malformed. Adding or removing hints
  never changes the version, and a file without hints keeps its exact text.
- The list holds 1 to 16 strings. Each holds 1 to 500 Unicode scalar values (characters), has no
  unpaired surrogate, and contains at least one character other than Unicode `White_Space` and
  U+FEFF, the byte order mark. The character 🧩 counts once and a letter with a combining accent
  twice.
- The decoders keep each hint exactly as written, including surrounding whitespace, line breaks and
  repeats, and keep the order. Hints are plain text, never markup, and must be displayed as text.
- Errors name the hint by index, such as `- authorHints[2]: The hint contains only whitespace`.
  Other names, such as `authorHint`, and hints inside `rules` are unknown fields.
- Requests carry the hints with the puzzle. The engine validates them like every other field but
  ignores them: solving, checking and mechanical hints give the same results with or without them.
  Which hints a player has revealed is play state and never belongs in the file.

`formatPuzzle` and `formatDigitPuzzle` write `authorHints` after `title`, one hint per line, and
omit the field when the list is missing or empty.

### Cells and edges

Cells are numbered from 0 in row-major order: the cell in row `r` and column `c` has ID
`r * width + c`. A hole is not part of the board: it has no color, no edges, and belongs to no
region. Every other cell is active. IDs identify cells independently of how they are drawn.

An edge is the side shared by two orthogonally adjacent active cells. Write their IDs with the lower
ID first. A pair that wraps from the end of one row to the start of the next is invalid. The same
pair may appear once in each of `edges`, `relations`, and `differences`. Repeating a pair within one
list is an error, even if the clues agree.

Clue lists need not be sorted. The decoder and formatter preserve their order.

### Meaning of an answer

In `"colors"` or `"both"`, each active cell takes a color or, with tile runs enabled, a tile value.
In `"borders"` or `"both"`, each internal edge takes a state. A version 1 puzzle uses `"both"`.
Variables fixed by clues remain answer variables, and they remain answer variables when a rule is
disabled. Two answers are distinct when any of these variables differ, so a colors-only puzzle never
has extra answers that differ only in borders.

- **Open** edges connect their two cells. A **region** is a set of active cells connected through
  open edges.
- A **border** must separate two different regions. A border between two cells that are connected
  another way is invalid, whatever the rules say.
- With `alternate`, cells sharing a side have opposite colors, across borders too.
- A `same` relation requires its two cells to have the same color and a `different` relation
  opposite colors, whatever the edge between them.
- With a `regionSize`, every region has exactly that many cells.
- With a `regionShape`, every region must match the template under the translations and rotations
  described in [Version 3](#version-3). Setting either rule to `null` disables only that rule.
- With `runs`, every clued row and column must have exactly the clued stretches of ink described in
  [Version 4](#version-4). A `null` line clue, or `runs: null`, restricts nothing.
- With `areas`, the region containing each marked cell has exactly the marked number of active
  cells, as described in [Version 5](#version-5).
- With `differences`, the regions containing the two cells of each clued side differ in size by
  exactly the clued number, as described in [Version 6](#version-6).
- With `shapes`, the region containing each marked cell matches the cell's template, as described in
  [Version 7](#version-7).
- With `counts`, each target has exactly the given number of cells of the given color, as described
  in [Version 8](#version-8).
- With `chains`, each path condition holds after joining and possibly negating its steps, as
  described in [Version 9](#version-9).
- With `tileRuns`, every active cell's answer is a tile value instead of a color, fixed values hold,
  and every clued row and column has exactly its clued runs, as described in [Version
  10](#version-10).
- Every clue must match the answer.

Region rules apply only when edge states are answer variables; a colors-only puzzle has no borders
and no region size, area, size difference, or shape clues.

An `Answer` lists every variable and always has both arrays: `colors` has one `[cell, color]` per
active cell and `edges` one `[a, b, state]` per internal edge, each sorted by ascending IDs, which
is the order of `activeCells` and `internalEdges`. The array for a kind of variable the answer mode
disables must be empty: a colors-only answer has `"edges": []` and a borders-only answer
`"colors": []`.

An answer to a puzzle with tile runs has `"colors": []`, the usual `edges`, and a `tiles` array of
one `[cell, value]` per active cell, fixed cells included, sorted by cell ID. Every other answer
omits `tiles`. Neither the palette order nor an ink's color is an answer variable. `formatAnswer`
writes `tiles` after `edges`.

An answer to a digit puzzle is `{ "colors": [], "edges": [], "digits": [[0, d], …] }` with one
`[cell, digit]` for each of the N² cells, givens included, in ascending cell order, and no `tiles`.
Its digits are its only answer variables, so two answers are distinct exactly when some cell's digit
differs. Every other answer omits `digits`. `formatAnswer` writes `digits` after `edges`.

An answer to a version 13 puzzle whose `shading.digits` is `null` also has `"shaded": [cell, …]`,
the shaded cell IDs in strictly increasing order; every other cell is clear, and `[]` shades none.
Two such answers are distinct when a digit or a cell's shading differs. Every other answer omits
`shaded`, including one whose shading follows from its digits. `formatAnswer` writes `shaded` on one
line after `digits`.

## Engine messages

A request is `{ "op": "solve", "puzzle": PuzzleDocument, "limit"?: n }` or
`{ "op": "check", "puzzle": PuzzleDocument, "answer": Answer }`, for a puzzle of any version, or a
[hint request](#hint-requests) for a digit puzzle. The optional `limit` is a node budget from 1 to
2^53 − 1. Without it the engine uses its default budget. Searches for cell values and regions share
this budget. Tile runs, two-color runs, counts and path conditions can all give an inconclusive
result even in `"colors"` mode. When a tile cell has multiple possible values and the engine
branches on it, each value tried costs one node. On boards wider or taller than eight cells, each
inspection of a line with a run or tile clue while following a choice also costs one node. On those
larger boards, the region search spends a node for every 64 cells it visits while looking ahead.
Initial deductions before any choices are free.

The native JSON interface and the WebAssembly worker accept up to 1 MiB per request, including the
puzzle and any submitted answer. A 25 by 25 puzzle with a shape clue on every cell can exceed the
previous 256 KiB limit.

Digit puzzles have the same budget. Each digit tried at a branch costs one node. Filling the only
possible digit in a cell or the only possible place for a digit in a group costs nothing.

| Request | Status         | Other fields                                                    |
| ------- | -------------- | --------------------------------------------------------------- |
| solve   | `none`         | `solutions: []`: the search proved there is no answer.          |
| solve   | `unique`       | `solutions` holds the one answer.                               |
| solve   | `multiple`     | `solutions` holds two distinct answers.                         |
| solve   | `inconclusive` | The budget ran out; `solutions` holds none or one answer found. |
| check   | `valid`        | None.                                                           |
| check   | `invalid`      | `message` explains which rule or clue the answer breaks.        |
| hint    | `hint`         | `cell`, `digit`, `technique` and `message`; see below.          |
| hint    | `no-hint`      | `reason` and `message`; see below.                              |
| any     | `error`        | `message` explains why the request is malformed.                |

The order of `multiple` solutions is not significant. An answer that does not match the puzzle's
variables, for example one that is incomplete, unsorted, colors a hole, or assigns a variable the
answer mode disables, makes the check request malformed (`error`); a complete answer that breaks a
rule or clue is `invalid`. For tile puzzles, a missing `tiles` array, `tiles` on a puzzle without a
tile layer, a value naming no tile of the puzzle, or a value on a hole is also an `error`.
`decodeAnswer` and `decodeRequest` refuse an answer that has both colors and tiles, or a value that
is not one uppercase letter or `"."`, because it is malformed for every puzzle.

For digit puzzles the statuses mean the same. A digit answer that is incomplete, unsorted, lists a
cell twice or outside the board, holds a digit above N, or carries colors, edges or tiles is an
`error`, as is an answer without `digits` to a digit puzzle or one with `digits` to any earlier
version. A complete answer that changes a given or repeats a digit in a row, column, enabled box or
custom group is `invalid`, and the message names the cells by coordinate and a custom group by its
number. `decodeAnswer` refuses digits beside colors, edges or tiles and digits outside 1 to 9.
`decodeRequest` also refuses a check whose answer belongs to the other family: a digit puzzle needs
`digits` and other versions must omit them.

With shading, a complete answer whose shaded cells break a clued row or column is `invalid`. A
missing `shaded` list where shading is independent, `shaded` on any other answer, and a shaded cell
outside the board, repeated or out of order are an `error`. `decodeAnswer` refuses `shaded` without
`digits` and a list that is not strictly increasing, and `decodeRequest` refuses `shaded` where the
puzzle does not take it and its absence where it does.

### Hint requests

`{ "op": "hint", "puzzle": DigitPuzzle, "entries": [[cell, digit], ...], "limit"?: n }` asks for one
explained step from a digit puzzle's current play state. Hints are unavailable for a version 13
puzzle with shading: the engine answers with an `error` whose message is
`Hints are unavailable on grids with run clues.`, and `decodeRequest` refuses the request. Version
13 with `shading: null` gets hints as version 12. `entries` is required and lists only the player's
digits, in any order. The givens come from the puzzle. Omit pencil marks. An entry off the board, on
a given, on a cell that already has an entry, or with a digit outside 1 to N makes the request an
`error`, as does any other puzzle version. `limit` is validated and defaulted as for a solve
request.

The engine checks the board before suggesting anything. A hint must hold for every possible
completion. When the engine cannot place a digit, it returns `no-hint` with a `reason` and a
`message`.

| `reason`     | Meaning                                                                                 |
| ------------ | --------------------------------------------------------------------------------------- |
| `complete`   | Every cell is filled and no rule is broken.                                             |
| `conflict`   | Two placed digits repeat in a row, column, enabled box or custom group.                 |
| `impossible` | No digits clash, but the current board has no completion.                               |
| `limit`      | The budget ran out while checking for a completion or trying short contradictions.      |
| `stuck`      | The board has a completion, but these techniques found no step. Other methods may work. |

For a board with a completion, the engine tries the following techniques in order. A successful
response has status `hint` and includes `cell`, `digit`, `technique` and `message`.

1. A `naked-single` has just one candidate. Every other digit already appears in a row, column, box
   or group containing the cell.
2. A `hidden-single` has just one possible location in a row, column, box or custom group of N
   cells. A shorter group can rule digits out but cannot require every digit.
3. For a `contradiction`, the engine tries one of two candidates and follows up to eight singles. If
   a cell runs out of candidates or a full group has nowhere to put a required digit, the other
   candidate is forced. The engine prefers proofs with fewer steps.

`cell` is always empty on the requesting board, and `digit` does not repeat a placed digit in any
group containing it. `hintIssue` checks both conditions. `runEngine` rejects a reply that fails
either. `message` must contain a nonblank explanation. The search spends one node per digit tried at
a choice until it finds a completion, then one per assumption it tests for a contradiction. It can
return a proof it has already found even if the remaining budget runs out. `HintResponse` covers
both hint results and excludes `error`.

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
`fixtures/`, and confirms the expected statuses in `fixtures/modes.json`, `fixtures/shapes.json`,
`fixtures/runs.json`, and `fixtures/areas.json` and the check verdicts of version 2 and later by
enumerating every answer with `test/enumerate.ts`, which shares no code with the engine.
`test/differences.test.ts` does the same for version 6 and `fixtures/differences.json`, including
the size difference diagnostics and the version 5 layout that version 6 extends.
`test/cell-shapes.test.ts` does the same for version 7 and `fixtures/cell-shapes.json`, including
the shape clue diagnostics and the version 6 layout that version 7 extends. `test/counts.test.ts`
does the same for version 8 and `fixtures/counts.json`, including the count clue diagnostics, the
version 7 layout that version 8 extends, and the exact answer counts and witnesses of its acceptance
examples. `test/chains.test.ts` does the same for version 9 and `fixtures/chains.json`, including
the path condition diagnostics, the version 8 layout that version 9 extends, and the issue's exact
answer counts and witnesses. For small colors-only count and path condition examples the tests also
assign one cell at a time, dropping a branch once a count can no longer be met or a condition is
already settled as failing, and require the same answers as trying every coloring. A condition is
settled early only as play feedback would settle it: a step with a blank end is undecided, one
mismatch settles `"all"` and one match settles `"any"`. A 64-cell path is enumerated only beside run
clues that leave few colorings per row. For borders-only shape, area, size difference, and shape
clue examples it also tiles the board with placed regions, a second independent method, and requires
both methods to find the same answers. The tiling matches shape clues by placing each turn of the
template on the region, while the first method compares normalized keys. The area, size difference,
and shape clue tests also pin the exact answer counts and unique partitions from their acceptance
examples. For run clue examples the enumerator first keeps only the colorings of each row that match
its clue, then checks every candidate against every rule. It confirms that keeping column colorings
instead, or every coloring where that is affordable, finds the same answers. `test/tiles.test.ts`
covers version 10 and `fixtures/tiles.json`, including the tile layer diagnostics, the version 9
layout that version 10 extends, and the issue's exact answer counts. It lists each line's values in
two independent ways, by placing the clue's runs with their required gaps and by trying every value
on every cell and reading the runs back, by rows and by columns wherever that is affordable, and
requires every method to find the same answers. On boards of up to six cells it also ignores the
clues while listing lines. `test/wasm-parity.test.ts` runs the same files through the WebAssembly
module in Node.js. `test/large-grids.test.ts` covers version 14 and `fixtures/large-grids.json`: the
limits of every version, located diagnostics, round trips, the geometry of a 25 by 25 board, and
hand-built answers checked by an independent rule checker, which proves each `unique` case's answer
and two answers for each `multiple` case without enumerating the large boards. Boards whose lines
admit few values are also enumerated. `test/large-grids-wasm.test.ts` sends the same file to the
WebAssembly module, requires each status, checks every witness independently, and requires each
`unique` case's hand-built answer. `test/author-hints.test.ts` covers written hints in every version
with `fixtures/author-hints.json`: the limits, the whitespace and surrogate rules checked against
every code point, indexed diagnostics, decoding requests, and canonical text that matches the same
puzzle without hints once the hint lines are removed. `test/author-hints-wasm.test.ts` requires the
WebAssembly module to give the same solve, check and hint results with and without hints, and to
refuse every malformed list. The Rust tests read the same files, which keeps the native and
WebAssembly results tied to one set of expectations.

`test/digits.test.ts` covers version 11, `fixtures/digits.json`, `fixtures/digit-checks.json`, and
`fixtures/digit-malformed.json`: decoding, diagnostics, canonical text, the request and response
contract, and every expected status and check verdict. `test/digit-groups.test.ts` covers version 12
and `fixtures/digit-groups.json` in the same way, including the exact counts of the custom group
acceptance examples. `test/digit-runs.test.ts` covers version 13, `fixtures/digit-runs.json` and the
version 13 checks. `test/enumerate-shading.ts` lists shading boards row by row and column by column,
pruning lines that can no longer match, and on 4 by 4 boards tries all 65,536 boards. It tests each
digit grid's own shading against the clues rather than pairing results of separate searches.
`test/digit-runs-wasm.test.ts` sends the same files to the WebAssembly module, checks every returned
answer against every rule on the same candidate, and confirms that budgets only make results
inconclusive. `test/enumerate-digits.ts` counts completions in two independent ways, a search over
cells and an exact cover search with Knuth's Algorithm X, and on 4 by 4 boards a third way that
tries every combination of row permutations. The exact cover search requires every digit in a row,
column, box or full-length group and at most one of each digit in a shorter group. All methods find
288 boxed and 576 unboxed blank 4 by 4 boards and the issues' answers. `test/digits-wasm.test.ts`
runs the digit and group fixtures through the WebAssembly module, checks every returned answer
independently, and confirms that a budget only ever turns a result inconclusive.

`test/digit-hints.test.ts` covers hint requests and responses and `fixtures/digit-hints.json`. It
derives every expected result again with `test/hint-reference.ts`, which applies the three
techniques from their definitions without engine code, confirms each step against every completion
counted by two or three methods, and checks the examples from issue 41 cell by cell.
`test/digit-hints-wasm.test.ts` sends the same file to the WebAssembly module. It accepts any step
the technique proves when the fixture does not pin a cell, checks each step's premise and its
agreement with every completion on the smaller examples, and replays the placements in contradiction
explanations. It also fills _Morning squares_ one hint at a time and checks that small budgets can
stop the search without producing an unsupported deduction.
