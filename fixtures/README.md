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
- `differences.json` lists version 6 puzzles with size difference clues in the same layout. It
  covers the [size difference](https://github.com/viell-dev/slop-logic-grids/issues/25) acceptance
  examples: two cells with a zero have two answers, one with either fixed side, and none for a one;
  the three by three ring has one answer for A1–B1 = 0, C1–C2 = 1 and A2–A3 = 2, then 2, 19 or 23
  without each clue, 2 or 0 with A2–A3 at 3 or 4, and none with A1–B1 fixed to a border; and three
  by two with B1 = 1 has 12, 2, 1, 1 and 0 answers for A1–A2 = 0 to 4. The rest cover clues listed
  out of order, a region completed before the other starts, anchors reached late, cycles of sides, a
  number too large to fit, areas, region size and shape, and colors, relations, alternation, runs
  and three clues on one side in `"both"` mode, and a colors-only puzzle with an empty list.
- `cell-shapes.json` lists version 7 puzzles with shape clues in the same layout. It covers the
  [shape clue](https://github.com/viell-dev/slop-logic-grids/issues/27) acceptance examples: three
  by two has 74 partitions, 10 with A1 = 4, one with a T at A1 and two with the T at B1, one again
  with Ts at both; an S at A1 has one answer, turned or moved on its grid too, and its mirror image
  none; the ring around B2 has 248 partitions, 10 for two threes, one for Ls at A1 and C2, 16 or 32
  for either alone, and none with the second L at C1, and a straight three at C2 leaves two answers
  that A2–A3 = 1 or 2 settles and 0 rules out; and four by three without B2 has 4,612 partitions,
  one with all four clues, then 8, 9, 2 and 2 without each, none with the D2 template mirrored and a
  different one for C1–C2 = 3. The rest cover clues listed out of order, anchors reached late,
  agreeing and conflicting clues in one region, symmetric templates, templates too large for the
  board, holes, fixed sides, areas, differences, region size and shape rules, fixed colors,
  relations, alternation and runs in `"both"` mode, and a colors-only puzzle with an empty list.
- `counts.json` lists version 8 puzzles with count clues in the same layout. It covers the [count
  clue](https://github.com/viell-dev/slop-logic-grids/issues/29) acceptance examples: _One crossing_
  on three by two has one answer, then 2, 2, 4 and 3 without each clue in turn, 0, 1, 2, 1, 0 and 0
  for a path count of 0 to 5, two with the path stopped at C1, and the same answer with the row
  label moved, the path reversed or dashed, or the clues listed in reverse; _Around the bend_ on
  three by three without B2 has one answer, then 4, 2, 4, 8 and 7 without each clue, 1, 3, 3, 1, 0,
  0 and 0 for a yellow count of 0 to 6, and none with C1–C2 different. The rest cover zero, all, too
  many and conflicting totals, repeated and agreeing clues, fixed colors, alternation, relations,
  runs with either ink, holes and a line of holes, every border rule in `"both"` mode including one
  coloring with two partitions, a 64-cell path on the largest board, and a borders-only puzzle with
  an empty list.
- `chains.json` covers the [version 9 path
  conditions](https://github.com/viell-dev/slop-logic-grids/issues/31). Two different-color steps
  admit 2, 6, 6 and 2 colorings for all, negated all, any and negated any. Negating the two steps
  separately admits only 2. _Crossing conditions_ has one answer. Reversing the cells of either path
  gives two answers. Reversing its comparisons too restores the original answer. Other cases include
  overlapping clues, counts, relations, runs, cutouts, one coloring with two partitions and a path
  visiting all 64 cells.
- `tiles.json` lists version 10 puzzles in the same layout. It covers the [tile
  run](https://github.com/viell-dev/slop-logic-grids/issues/35) acceptance examples. _Three by two_
  has one answer, its rows alone allow three, and swapping A and B in the columns leaves none. On
  five by five the rows alone allow 18,000 boards and all ten clues one; swapping the first two
  column clues gives 2, the first and fourth 0, replacing B with A 16, and replacing A and B with
  W 48. Three cells over four values have 64 answers without a clue and one with an empty clue,
  `1A 1B` with a fixed middle background gives A.B, and with the middle cut out `1A 1A` has one
  answer and `2A` none. The rest cover fixed values, reversed, repainted, reordered and look-alike
  inks, every split orientation, holes, the largest palette with maximal lines on the largest board,
  border rules beside tiles in `"both"` mode, and version 10 puzzles without a tile layer.
- `large-grids.json` lists `{ name, puzzle, status }` entries for version 14, whose boards reach 25
  by 25, with the solve `status` each must get: `none`, `unique`, `multiple`, or `error` for an
  input every decoder and the engine must refuse. The 20 by 15 _Blue frame_ has first and last rows
  of 20, first and last columns of 15 and `1 1` everywhere else, which leaves one answer, and none
  with a yellow corner. The rest cover boards from 1 by 1 to 25 by 25, cell and edge IDs up to 624,
  runs of 25 and up to 25 runs in a line in two colors and tiles, holes, large boards forced by
  region sizes, area, size difference and shape clues, counts and paths, and blank boards with many
  answers. Errors cover version 10 files beyond its 8 by 8 board and 8 runs of 8, version 14 sides,
  runs and run counts above 25, references past cell 624, the limits that version 14 keeps, and
  missing or extra fields.
- `digits.json` lists version 11 digit puzzles in the same layout. It covers the [digit
  group](https://github.com/viell-dev/slop-logic-grids/issues/38) acceptance examples. _Morning
  squares_ has 40 givens and one answer, two without C1, and none with F1 as 7 (no direct clash) or
  A1 as 6 (a duplicate in row 1). _Four corners_ has one answer and two without boxes; A1 as 4
  selects the second, and with boxes that 4 clashes in a box. Blank 4 by 4 boards have 288 answers
  with boxes and 576 without. The rest cover givens listed in reverse, a contradiction without a
  direct clash, clashes in a column, a row and only a box, boards filled except I9 or D4 or
  completely, a minimal 9 by 9 that single candidates cannot finish, blank 9 by 9 boards for small
  budgets, a single given at cell 80, and a 100-character title.
- `digit-groups.json` lists digit puzzles with [custom
  groups](https://github.com/viell-dev/slop-logic-grids/issues/40) in the same layout, mostly
  version 12. The first three entries are the acceptance examples, each with one answer. _Three and
  two_ has 6 answers without groups, 2 with Group 1 alone and 4 with Group 2 alone, and none with
  Group 2 moved to B2 and A4. _Four hooks_ has none with boxes added, 2 with boxes alone, and 144
  without givens or boxes. _Crossing nine_ has 217 without groups, and 2 or 14 with either diagonal
  alone. The rest cover version 11 copies, empty group lists, permuted groups, cells and givens,
  repeated groups and built-in groups written as groups, givens repeated only within a group, a
  short group that leaves a digit out, distant pairs, blank 9 by 9 boards for small budgets, and 64
  groups.
- `digit-runs.json` lists version 13 digit puzzles with [shading run
  clues](https://github.com/viell-dev/slop-logic-grids/issues/45) in the same layout. _Even picture_
  comes first and has one answer. Its givens allow 12 grids, its clues 512 boards, and 6,144 pairs
  when shading is independent. Removing any one clue leaves two answers, column D as 3 none, and
  column D as 1 1 another single answer. The rest cover other digit sets including single digits and
  all N, reordered digits, unclued, empty and impossible lines, custom groups, boards without boxes,
  independent shading with one, several or no answers, and 9 by 9 boards that pick one of _Crossing
  nine_'s 217 grids without groups, or add an independent frame to it.
- `digit-checks.json` lists answers to version 11 to 13 puzzles, and digit answers sent to earlier
  versions, with `name`, `puzzle`, `answer`, and the expected `valid`, `invalid`, or `error` status.
  `puzzle` is always an object. It covers both answers of each acceptance example, changed givens,
  repeated digits including the last cell of row 9, answers valid only without boxes or groups, an
  answer that breaks only Group 2 of _Three and two_, shaded cells that break or match run clues,
  and malformed answers, including `shaded` lists that are missing, out of order, off the board or
  on puzzles that do not take them.
- `digit-malformed.json` lists `{ name, puzzle }` inputs every document decoder and the engine must
  refuse: wrong versions, sizes and boxes, malformed or out of range givens, repeated cells, fields
  of the other family, `groups` outside version 12 or missing from it, malformed, short, long or out
  of range groups, a cell repeated within a group, more than 64 groups, `shading` outside version 13
  or missing from it, and malformed shading: wrong clue counts, runs too many or too long for the
  board, and empty, repeated or out of range shaded digits.
- `digit-hints.json` lists [Sudoku hint
  requests](https://github.com/viell-dev/slop-logic-grids/issues/41) as
  `{ name, request, expected }`. `request` is sent exactly as written. `expected` is
  `{ status: "hint", technique }`, with `cell` and `digit` only when the technique allows one step
  on that board, `{ status: "no-hint", reason }`, or `{ status: "error" }`. It covers the issue's
  examples, including the group and diagonal variants, entries in either order, _Morning squares_
  with a clash, a wrong entry without one, F1 given as 7, and every open cell filled, blank boards,
  a board whose impossibility takes more than one search node to prove, malformed entries, puzzles
  and budgets, and version 13 puzzles: hints as in version 12 without shading and an `error` with
  shading.
- `author-hints.json` lists `{ name, puzzle, valid }` entries for the optional [written
  hints](https://github.com/viell-dev/slop-logic-grids/issues/42) of versions 1 to 14. `puzzle` is
  always an object, and `valid` says whether every document decoder and the engine accept it. Valid
  entries have two hints in each version, one hint, 16 hints, hints of exactly 500 characters
  counted as Unicode scalar values (ASCII, characters outside the Basic Multilingual Plane, and
  letters with combining accents), repeats, surrounding whitespace and line breaks, markup, a byte
  order mark before a letter, a zero width space or Mongolian vowel separator alone, which are not
  `White_Space`, and control characters. Invalid entries have an empty list, 17 hints, an empty
  hint, 501 characters, hints made only of `White_Space` characters or byte order marks, entries
  that are not strings, a list of the wrong type, other field names, and hints inside `rules`.
  Unpaired surrogates have no portable spelling in a shared file, so each runtime tests them
  separately.
- `checks.json` lists answers to check, with the expected `valid`, `invalid`, or `error` status.
  `puzzle` names an example file or contains a puzzle of any version.
- `accepted.json` lists valid puzzles of every version at the edges of the format, and
  `malformed.json` lists inputs every decoder must refuse, including mixed versions, clues for
  answer variables a mode disables, invalid region shapes, malformed run clues, and malformed or
  misplaced area, size difference, shape, and count clues, path conditions, and tile layers.

Expected statuses never depend on which answers a search finds first. The TypeScript tests confirm
every `modes.json`, `shapes.json`, `runs.json`, `areas.json`, `differences.json`,
`cell-shapes.json`, `counts.json`, `chains.json`, and `tiles.json` status and every check verdict of
version 2 and later by enumerating all answers independently of the engine. The `large-grids.json`
boards are too large to enumerate, so the tests check a hand-built answer for each `unique` entry
and two for each `multiple` entry with the same independent rules, and enumerate only boards whose
lines admit few values. Every `digits.json`, `digit-groups.json` and `digit-runs.json` status and
`digit-checks.json` verdict is confirmed the same way, with two or three independent counting
methods.
