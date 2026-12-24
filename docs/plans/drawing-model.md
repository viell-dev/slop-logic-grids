# The drawing model

What a design consists of, how places are named, what the file looks like, and what each kind of
grid has to supply. [Prototype 22](./prototype-22.md) and [Prototype 23](./prototype-23.md) build on
it. Authors never see any of these names.

Change this document in the same pull request as the code. [The example file](./example-design.json)
holds all six kinds of mark and every kind of place, some of them several times, and is the first
test fixture.

## 1. The design

```ts
interface Design {
  format: "logic-grids";
  version: 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
  id: string;                           // random, made once, kept through every save
  title: string;
  rules: string;                        // as typed, with a little CommonMark in it; never interpreted
  colours: Ink[];                       // the design's own colours, in the order of their first use
  grids: Record<string, Grid | ClueBlock>;
  looks: Record<string, Look>;          // only in the file: equal looks are written once
  tools: Record<string, { name: string }>; // only in the file: the ready-made tools that marks name in `by`
  start: Record<Key, Mark>;
  end: Record<Key, Mark>;
  play?: {
    fills?: "shade" | "divide"; borders?: "trace" | "divide"; greyAfter?: number;
    answers?: Answers; leftOut?: Key[];
  };
  meaning?: Meaning;                    // what the marks mean to the engine
}
interface Meaning {
  marks: Record<string, Sort>;          // by a name that stays: m1, m2, …
  rules: { use: string; with: Record<string, Tree> }[];
  numbers?: { from: number; to: number };
  empty?: true;                         // cells may stay without a number
}
interface Sort {
  kind: MarkKind;
  look: string;
  on?: "cell" | "part" | "side" | "half" | "corner" | "spot" | "spoke" | "clue" | "free";
}
type Tree = number | boolean | string | null | Tree[];
interface Answers {
  Write?: Where & { name?: string; choices?: string; long?: boolean; ignoreCase?: boolean };
  Shade?: Where & { name?: string; choices?: Choice[]; anyLook?: boolean };
  Place?: Where & { name?: string; choices?: Choice[]; ignoreDirection?: boolean };
  Trace?: Where & { name?: string; choices?: Choice[]; anyLook?: boolean };
  Connect?: Where & { name?: string; choices?: Choice[]; anyLook?: boolean; perLine?: boolean; directed?: boolean };
  Divide?: Where & { name?: string; added?: boolean };
}
interface Where {
  grids?: string[];
  on?: ("cell" | "piece" | "side" | "corner" | "spot" | "cut")[];
  locks?: { look: string; role: "given" | "scenery" | "skip" | "open" }[];
}
type Choice = { look: string; turn?: number; facing?: number };
```

In memory every mark holds its look as a value that is never changed in place. Restyling gives the
mark a new value. **Select same look** compares values. Sharing happens only when a file is written,
so no look can be left over or missing.

**Own colours** are all colours in marks, grids and answer choices except the standard ones of the
colour line. The list only keeps their order, so that they stand in the same place in the designer
and the player. When a file is written, those that nothing uses are left out. When one is read,
those that are missing are added in the order of the file.

An End without marks counts as no End.

Version 7 adds the author's answers to the [two possible readings of
End](./prototype-23.md#2-how-the-program-knows-what-a-solver-may-do). Each choice applies to the
whole design where that question arises. The author can also set `greyAfter`, a whole number from 1
to 250,000. It offers the solver a switch to dim characters once they appear that often, counting
givens and answers.

Version 8 adds `answers`. The author can change the name of any tool and set the characters, length
and case comparison for Write. A string of characters supplies the keys, one per distinct visible
character, with a space as a key too. Setting `long` to false limits the answer to one character
even if End holds longer text. A missing setting follows [the proposal from
End](./prototype-23.md#3-setting-it-up).

Version 9 adds choices and comparison settings for drawings. Each choice refers to a look in the
same table as the marks, of the kind the tool draws. A symbol can have a `turn`. A split tile keeps
`facing` in degrees clockwise from up for the first colour, since the spoke where it starts depends
on the cell. Choices form a non-empty list. They can supply a tool without marks in End, as can
`added` for Divide. For Connect, `perLine` overrides the `apart` setting of all its looks in Play,
with false for joined pairs and true for whole lines. See [the comparison
rules](./prototype-23.md#6-comparing-with-the-authors-answer) for the other switches.

Version 10 adds two independent lists. Each must have at least one entry if present. `grids` names
grids and clue blocks by id. Removing a grid removes its id from every list in the same undo step.
If the last id goes, the tool follows the drawing again. `on` lists the kinds of places allowed by
the tool. Write and Connect use cells. Shade takes cells and pieces, and Place also takes sides,
corners and spots. Trace and Divide require sides, including half sides, and can also allow cuts.

Version 11 adds `locks`. Each entry names a look from the same table as the drawings. A tool can
treat a look of its own kind as a given or as scenery. Divide uses border looks. A tool that uses
cells can also skip or open cells by fill look. For Shade these are independent choices. Each
decision appears at most once per look and tool. The absence of a decision means Auto. A saved
choice still applies when another mark of that look is drawn in Start.

Version 12 adds `leftOut`, the keys of marks kept in End but omitted from the proposal and the
comparison. The writer lists them in End order using the new numbers it gives the marks, including
those sharing a place. A key that no longer names a mark in End drops out. Undoing a deletion
restores the mark and the decision together.

Version 13 adds `over` to [lines](#3-marks), `runsOn` to the [look](#looks) of a text, and
`meaning`, which the [Rules view](./prototype-25.md) writes. Nothing in `meaning` changes how a
puzzle looks or plays.

- **`marks`** names each sort of mark that a rule speaks about. A sort is all marks in Start of one
  kind and look on one kind of place, so a mark that is drawn later belongs to it. Lines and areas
  lie on many places and have no `on`. `heavy` stands for the heavier lines of a grid, which are no
  marks. A sort leaves the file with its last rule, unless it has `about` or `side`.
  - **`text`** is what all texts of a sort say, or those that belong to its areas. A number is no
    part of it: `12×` and `6×` are both `#×`, and `12` has no `text`. Signs that point are all `<`.
  - **The paint of a clue** is no part of the look, as it says which colour the clue counts.
  - **`side`** is there when the clues at each side of the grid are a sort of their own, such as
    `left` or `upper right`. A sort with a side stays in the file without a rule.
  - **`about`** says what each mark of the sort is about, where the author has chosen it or where it
    depends on the other marks: `self` for the place that it stands on, `region` for the region
    around it, and a number for so many cells of the line that it stands beside. For borders `self`
    means that they are single walls, although they divide the grid.
- **`rules`** are ready-made rules of the engine. `use` is the name of one, and `with` holds what
  its blanks are filled with, as in [the engine's own files](../../crates/rules/FILE.md). `@m1`
  stands for a sort, `@m1 bare` for the lines without a clue of that sort, and `@Write` for what the
  player writes. `@Shade`, `@Place`, `@Trace` and `@Connect` do the same for the other answer tools,
  and `@Divide` stands for the areas between the player's walls. The reader only checks the size: at
  most 500 rules, 20,000 parts and a depth of 50. What a rule means is for the engine to say.
- **`numbers`** and **`empty`** are about `@Write`, and are there when the author has set them.
  Without `numbers`, End says what the player enters. There are at most 1,000 numbers.

The writer uses the earliest version that holds the settings, down to version 7 for just `fills`,
`borders` or `greyAfter` and version 6 without `play` and `meaning`. The reader accepts all eight.

While trying a puzzle, the player uses a separate document. Its grids and Start are copies of the
designer’s maps and its upper drawing begins empty. It uses the same keys, strokes and undo as the
designer. A solver's mark over identical scenery stays in the answer. Only the comparison reads the
saved answer after the tools have been proposed. The trial adds nothing to the design file. A game's
Divide borders have a map of their own so a Trace on the same side stays independent. They use the
same side, half and spoke keys. An implied border is read from the two areas next to it and has no
mark of its own.

The game also keeps notes by cell, crossed clues by Start key and ✕ by tool and place. Only the
game's upper drawing and its Divide borders go to Check. The game saves its changes in the browser,
including the undo position, so it can rebuild all of these maps from an empty answer. No solver
change can refer to the designer's grids, Start or settings.

## 2. Places

Every place has a short name that a person can read. `g1/` in front says which grid it belongs to.

| Place                           | Square               | Triangle                        | Clue block                      |
| ------------------------------- | -------------------- | ------------------------------- | ------------------------------- |
| Cell                            | `f:3,4`              | `f:2,1,L`, `f:2,1,R`            | `f:3;0`                         |
| Side                            | `e:3,4,N`, `e:3,4,W` | `e:2,1,N`, `e:2,1,W`, `e:2,1,E` | `e:3;0,A`, `e:3;0,L`, `e:3;0,H` |
| Corner                          | `v:3,4`              | `v:2,1`                         | `v:3;0`, `v:3;0,H`              |
| Half of a side at its first end | `h:3,4,N,0`          | `h:2,1,E,0`                     | `h:3;0,A,0`                     |
| Spoke 2 of that cell            | `r:3,4,2`            | `r:2,1,L,2`                     | `r:3;0,2`                       |
| Part: slices 0 to 3             | `p:3,4,0-3`          | `p:2,1,L,0-3`                   | `p:3;0,0-3`                     |
| Spot in the cell toward spoke 2 | `f:3,4#2`            | `f:2,1,L#2`                     | `f:3;0#2`                       |

- **Square** cells are `column,row`. `N` is the side above a cell, `W` the side to its left. The
  side below `f:3,4` is `e:3,5,N`, so a shared side has one name whichever cell you ask from.
  Direction `x` runs along a row and `y` down a column.
- **Triangle** cells come in pairs: `L` has its flat side up, `R` has it down. `N` is the flat side
  of `L`, `W` its left side, `E` the side between the pair. Direction `r` runs to the right, `q`
  down to the right and `s` up to the right.
- **Clue block** cells are `line;slot`. Slot 0 touches the grid and slots count outward. `A` is the
  outer side of a slot, `L` its side toward the line before and `H` its side toward the line after.
  `v:3;0` is the outer corner on the `L` side, `v:3;0,H` the one on the other. No name mentions a
  corner of the grid, so a border between two stacks stays there when the grid grows.
- **One line on the sheet has one name.** Where sides or corners lie on each other, the grid's name
  counts, so the rim under a clue block is always the grid's. Then comes the clue block listed
  first, and inside a block `A` and `L` come before `H`. Two stacks that stand level therefore share
  the `L` of the later one. At a step in the outline the same holds for slots of different number
  whose sides lie exactly on each other. Lines that overlap only in part stay two. With two names a
  border drawn from one side could not be erased from the other. The names follow from the
  positions, so work them out once per change of the grid.
- Coordinates may be negative. Cells are named by position on an endless lattice, so a place outside
  the grid already has a name, and adding lines on any side renames nothing.
- **Spokes** run from the centre of a cell. Even numbers go to corners, clockwise from the first
  corner: the top left one of a square, the left end of the flat side of `L`, the tip of `R`. Odd
  numbers go to the middles of sides. A square has eight, a triangle six. A clue slot has eight, and
  its first corner is the one on its `L` side that lies higher, or further left where both lie
  level. That is the same corner in the whole block, also where the slots slant another way, so a
  cut stays as it is when its stack comes to stand on another side of the grid.
- **Half a side** runs from its middle to one of its ends: `0` to the end that the kind lists first,
  `1` to the other. On squares the first end is the left or upper one. Only borders sit on halves,
  and a side whose halves have the same border holds it under the name of the side.
- **Slice** _i_ lies between spokes _i_ and _i_ + 1. A part lists its first and last slice,
  clockwise, and may run past zero: `6-1` is slices 6, 7, 0 and 1. Texts and symbols sit on a part
  between two drawn spokes. A fill may cover any run of slices, also when the cut beside it has
  gone. What is left of it in two runs is two fills, and a whole cell is always `f:`. The exact
  centre counts as slice 0.
- A **free point** has no grid: `@4.25,-1.5`, in sheet units. One sheet unit is one cell of a grid
  whose `unit` is 1.

## 3. Marks

A mark that sits on one place is stored under the name of its kind and place. Lines, areas and free
marks use a running number. It is not reused while a design is open, so undo can rely on it.

```ts
type Place = string;
type Key = string;                      // "fill|g1/f:3,0", "border|g1/e:4,2,W", "line|#12"
type Ink = "auto" | `#${string}`;       // six or eight hex digits

interface Common { look: string; z?: number; by?: string; share?: "beside" | "over" }  // `look` is a value in memory, an id in the file

interface TextMark extends Common { text: string; turn?: number; from?: number; at?: Place }   // `at` only for a free mark
interface SymbolMark extends Common { turn?: number; at?: Place }
interface FillMark extends Common { from?: number }                             // the spoke where a two-colour paint starts, in a text its backing
type BorderMark = Common;
interface LineMark extends Common { runs: Place[][]; over?: 2 | 3 }              // the stops under its bulb or ring, where that is more than one
interface AreaMark extends Common { cells: Place[] }
type Mark = TextMark | SymbolMark | FillMark | BorderMark | LineMark | AreaMark;
type LineEnd = "none" | "bulb" | "ring" | "arrow" | "bar";
```

| Kind     | Key                        | Sits on                                                        |
| -------- | -------------------------- | -------------------------------------------------------------- |
| `fill`   | place                      | Cells and parts                                                |
| `border` | place                      | Sides, halves of sides and spokes                              |
| `symbol` | place, or number when free | Cells, sides, corners, parts, spots                            |
| `text`   | place, or number when free | Cells, sides, corners, parts, spots                            |
| `line`   | number                     | Runs of cells, corners, middles of sides, parts or free points |
| `area`   | number                     | Whole cells                                                    |

- `~1`, `~2` after a key holds further marks of that kind at the same place. Which number a mark has
  means nothing except its order in the row.
- **Fills** that lie next to each other in one cell and are the same become one mark, and a cell
  that is the same all over has one fill for the whole cell. What can be seen then has one way to be
  stored, however it was painted.
- **Lines.** The first run goes from the first end to the second. Further runs are branches and
  start on a stop of an earlier run. Only the two ends of the first run have a bulb, ring, arrow or
  bar; a branch ends plainly. A closed line has the same first and last stop and is never drawn on
  past it: a drag that goes on from there starts a branch. Two stops may be on different grids.
- **`over`** is how many stops a bulb or a ring covers, for a number of several digits. It counts
  from the end inward, for both ends if both have one, and the first end takes its stops first. It
  belongs to the mark and not to its look, so arrows with one and with two cells in the ring are one
  sort to the rules. A line without a bulb and a ring has none.
- **Cutting a line.** The pieces that still hang together stay one line, and two pieces that meet
  end to end where nothing else passes become one again, so a loop cut once opens. The piece with
  the first end keeps the key, or else the one with the second end, and the others get new numbers.
  The cut sides get the end `none`, so a piece without both ends gets a look of its own.
- **Areas** may fall into separate pieces and stay one area. An area without cells is gone.
- **A label on an area is an ordinary text mark** in the corner spot of its first cell in reading
  order. It is selected, moved and restyled on its own.
- `turn` is in degrees, clockwise. It is not part of the look, so **Select same look** finds all
  arrows of one style whichever way they point. Where a drag starts the direction does count, and
  `from` too: another direction replaces, and only the same one erases. A shape says after how many
  degrees it looks the same again, and `turn` is stored below that: a bar turned half way round is
  the same bar, and a dot has no turn. A two-colour tile with its inks swapped and turned half way
  round is the same tile too, so it is stored with the ink that sorts first in front.
- `by` names the ready-made tool a mark was drawn with. It is only a hint for names. Nothing may
  depend on it being there.

### What replaces what

Marks of different kinds never replace each other. Two marks of the same kind at the same place do,
but only when they are the **same sort**:

| Kind     | Same sort                                                                                  | Not the same sort, so both stay     |
| -------- | ------------------------------------------------------------------------------------------ | ----------------------------------- |
| `fill`   | Always. A new fill takes the slices it covers, and what is left of an older one stays      |                                     |
| `border` | Always. A side has one line                                                                |                                     |
| `text`   | Always. Typing on a text replaces it                                                       |                                     |
| `symbol` | In a cell always. On a side or corner when the shape is the same                           | A dot and a chevron on one side     |
| `line`   | The same ends and dash, on the stretch they share. With `apart` only exactly the same line | A thermometer and a plain route     |
| `area`   | The same outline, in the cells they share                                                  | A dashed cage across a solid region |

Ink, size, width and direction never make another sort, so a black dot replaces a white one and `<`
replaces `>`. Ctrl adds the mark in any case, except for fills and borders, where a second one could
never be seen. One function, `sameSort(kind, a, b, place)`, answers this for drawing, moving,
pasting and the player.

### Several marks on one place

On a **side or corner**, texts and symbols that share the place stand side by side. The row follows
the side, or runs left to right on a corner, centred on the place. Symbols come first, then texts,
each in the order they were added: a new mark takes the number after the highest one there. A row
longer than 0.9 of the side shrinks to fit. In a **cell** they lie over each other, because a digit
on a shape is the common case, and spots offer smaller places. `share` is set only on a mark that
does it the other way. The panel sets it on all marks of a place at once, and a mark that comes
there later, drawn, typed, moved or pasted, gets what they have. In a cell, a part or a spot the row
runs left to right and is centred like a single mark. Where only some marks are `over`, each of them
is centred on the place by itself and the others stand in a row.

### Looks

```ts
type Paint = Ink | { pattern: "hatch" | "cross" | "dots"; ink: Ink } | { split: [Ink, Ink] };
interface TextLook {
  ink: Ink; size: number; weight: 400 | 700; face: "sans" | "book" | "mono";
  backing?: "halo" | "disc" | "ring" | "box" | "place"; backingPaint?: Paint;
  runsOn?: true;                        // keep the size and go on over the next cells, and don't shrink into this one
}
interface SymbolLook {
  shape: string | { character: string } | { cells: [x: number, y: number][] };
  ink: Ink; size: number; open?: true;  // open shapes are filled with the paper behind them
  line?: "cut" | "join" | "keep";       // interrupt the lines there, bend the line of a side into the shape, or leave them
}
interface FillLook { paint: Paint }
interface BorderLook { ink: Ink; width: number; dash: Dash | "blank" }
interface LineLook { ink: Ink; width: number; dash: Dash; ends: [LineEnd, LineEnd]; apart?: true }   // apart: every drag stays a line of its own
interface AreaLook { outline: "dashes" | "line" | "sides" | "none"; ink: Ink; width: number; round?: true; wash?: Ink }
type Dash = "solid" | "dashed" | "dotted";
type Look = TextLook | SymbolLook | FillLook | BorderLook | LineLook | AreaLook;
```

Lengths are in cells of the grid the mark belongs to, and in sheet units for free marks. A line that
joins two grids uses the unit of the grid it starts on. A two-colour paint gives the first ink to
the half of the slices that start at `from`, which is a corner on squares and clue slots and any
spoke on triangles. A tile and the backing of a clue are the same choice in the player when inks and
`from` agree. In a text, `from` counts the spokes of the cell the text is in, or of a square where
it is in none. A disc or a box is split from corner to corner of its own outline, the way that faces
most nearly as that split. Two halves of one colour are stored as that colour.

## 4. Grids

```ts
interface Grid {
  kind: "square" | "triangle"; name: string;
  at: [x: number, y: number]; unit: number;                  // where its origin sits, and the size of a cell
  cells: [line: number, first: number, last: number][];      // both ends included; a hole is a missing stretch
  gaps: { axis: string; before: number; size: number }[];    // extra space before that line of the axis
  look: GridLook;
}
interface GridLook {
  dots: boolean; lines: "none" | "dotted" | "solid"; heavyEvery?: number;
  frame: "none" | "thin" | "heavy" | "corners"; paper?: Ink;
}
interface ClueBlock {
  kind: "clues"; name: string; of: string;
  axis: string; end: "start" | "end";                        // which lines, and at which end of them
  depth: number; slot: number; gap: number;                  // slots per line, length of one slot, space to the grid
  shifts: boolean;                                           // clues make room for one that is typed
  look: Pick<GridLook, "lines" | "frame" | "paper">;         // heavier lines follow the grid
}
```

- A stretch of cells lies on a row of squares, from column to column. On triangles the line is `r`,
  and the position is 2`q` for `L` and 2`q` + 1 for `R`.
- The bounds of a grid are the lowest and highest line it has cells on. They are not stored. Cutting
  out a whole last column and pushing that side in give the same design.
- A clue block has one stack per line, beyond the outermost cell of that line. Holes inside the grid
  make no extra stacks.
- The axis and end of a clue block never change. `depth` cannot go below the slots in use.
- With `shifts` a clue that finds no slot left moves the others of its stack out, and they close up
  when one goes. Slots trade places with everything in them. A stack can have empty slots. Nothing
  is worked out when a design is drawn or opened: a mark is where its name says.
- The first corner of a slot is the highest one, and the one further left when two are as high. The
  others follow clockwise. So spoke 0 is at the same end of every slot, whichever way the stack
  runs.

## 5. What each kind of grid supplies

**Only `geometry/<kind>.ts` may look inside the name of a cell, side or corner.** Tools, panels, the
renderer, the keyboard and files pass names around and ask the grid. Spokes, parts and spots are
written the same way for every kind, as the cell's name with another letter in front and numbers
behind. One shared pair of functions puts them together and takes them apart.

```ts
type Cell = string; type Side = string; type Corner = string;
type Point = readonly [x: number, y: number];                  // in cells of this grid

/** Squares and triangles take about forty lines each. */
interface Lattice {
  /** The directions a line of cells can run: 2 on squares, 3 on triangles, one more per extra dimension. */
  readonly axes: readonly string[];
  corners(cell: Cell): Corner[];                                // clockwise
  cells(corner: Corner): Cell[];                                // every cell that touches it
  /** Where this cell shows that corner. Two cells may show one corner in two places: at a gap or a fold. */
  point(corner: Corner, from: Cell): Point;
  /** Null where there are no cells at all. `near` keeps a drag on the layer it started on. */
  cellAt(p: Point, near?: Cell): Cell | null;
  nearest(p: Point, near?: Cell): Cell | null;                  // the same, but in a gap a cell whose edge is closest
  /** Lines other than its own sides where `nearest` stops giving this cell, such as the rim before a clue slot. */
  limits?(cell: Cell): [Point, Point][];
  side(a: Corner, b: Corner): Side | null;                      // one name for a shared side
  ends(side: Side): [Corner, Corner];
  beside(side: Side): Cell[];                                   // the two cells that share it, or one at a closed rim
  /** Straight on from a cell, with the direction to keep going in, which may turn at a fold. */
  step(cell: Cell, axis: string, dir: 1 | -1): { cell: Cell; axis: string; dir: 1 | -1 } | null;
  /** Which line of cells it lies on. Neighbouring lines have neighbouring numbers. */
  lane(cell: Cell, axis: string): number;
  heading(axis: string): Point;                                 // that direction on the sheet
  /** The same place, moved as `from` moves to `to`. Null when the shape cannot land there. */
  shift(place: Place, from: Cell, to: Cell): Place | null;
  /** The order in which the file lists cells. */
  position(cell: Cell): { line: number; at: number };
  cell(line: number, at: number): Cell;
  /** Whether this is exactly how the kind would spell one of its places. `f:02,1` is not. For reading files. */
  valid(place: Place): boolean;
}
```

Three things are kept apart: the **lattice** is endless and knows shapes, the **printed cells** are
a set kept in the grid, and **finding the place under the pointer** belongs to the sheet.

Written once on top, with no knowledge of any kind:

| Function            | How                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Paint and trace     | Two stroke machines, see section 7                                                                                                  |
| Cuts and parts      | Spokes to each corner and each side's middle; a part is a run of slices between drawn spokes                                        |
| Outline of a group  | Every side with the group on exactly one side, walked corner to corner, inset by the same distance                                  |
| Frame, holes        | The outline of the printed cells                                                                                                    |
| Lines of cells      | Walk `step` through printed cells, carrying on in the direction it hands back, and stop when back at the start                      |
| Arrow keys          | Follow a line of cells where one runs that way, otherwise take the touching cell most nearly that way. The opposite arrow goes back |
| Heavier every _n_   | Compare the `lane` of the two cells beside a side                                                                                   |
| Resize grips        | Move the lowest or highest lane of an axis. A new lane takes its cells within the other axes that reach the grid along a side       |
| Gaps                | One wrapper that gives back a `Lattice`: push each cell by the gaps its lanes have passed, square to those lines                    |
| Clue block          | One more `Lattice`: the sides where a grid's lines end, pulled outward along the line                                               |
| Width of a cell     | Twice the distance from its centre to its nearest side. All distances of the tools are fractions of it                              |
| Stacks that collide | A stack whose slots share area with a printed cell or an earlier stack is not placed                                                |

A mark on a side or corner that shows in several places, because of a gap, is drawn in the middle
between them. A border there is drawn on each. A gap whose lines are not both printed waits: one
past the highest lane pushes nothing, and one at or below the lowest pushes every cell alike, so the
grid stays where it stood and the lattice beyond its edge goes on without the gap.

**What a third dimension would still need.** `lane` gives one number, and so do `line` in the file
and `before` in a gap. That is enough while the lines of one direction lie side by side. In a stack
of layers they form a plane, so a line needs two numbers, and a gap between layers is counted across
them. On two stacked layers the drawing tools worked as they are. Clue blocks and gaps did not. The
change stays inside `geometry/` and the file entry of that new kind. Do not copy a line number into
a tool, or it will not.

## 6. Finding the place

By arithmetic, never by asking the browser what is under the pointer. Select does the same with the
shapes of the marks: what each one covers is worked out as plain areas, circles and strokes, which
also give the outline around it. So it finds marks on every grid in tests without a browser, and the
layers above the marks do not get in its way. A line counts as hit from 4 pixels beside it.

1. Take the grid or clue block with a printed cell under the pointer. The one drawn last wins.
2. Otherwise the nearest grid within one cell.
3. Otherwise the grid last used, continued beyond its rim.

A drag keeps the grid it started on until it ends. A clue block reaches one slot beyond its depth.
Between the two edges of a gap the pointer is **on the side**: Text and Symbol land there, Border
traces it, Fill and Area pass over it. This comes before any distance. Wherever the pointer is
across the gap, it counts as on the line, at the same point along it, and where two gaps cross it
counts as on the corner. On the rim between a grid and its clue block the grid wins.

Every cut in sight counts for finding a piece of a cell, also one from Start while End or the player
draws.

## 7. Strokes and changes

Two machines, configured by the tools:

- **Paint** visits the places the pointer passes, one step for each: cells for Fill and Area, pieces
  for Fill on a cut cell or with Shift, and whatever they land on for Symbol and Text. Fill and Area
  go from cell to cell across sides: a path exactly through a corner also visits the cells round it,
  the shorter way and of two ways the one with the cell whose name sorts first, so that the way back
  takes them back.
- **Trace** walks from stop to stop. The stop is a function of the pointer's position and nothing
  else, or none at all, and then the trace waits. Each step may draw one thing:
  - **Border** has corners and the middles of sides as stops. Arriving at a corner from a middle
    draws that side. Going from one middle to that of a neighbouring side passes their corner.
  - **Border with Shift** also has the centre. Close to a side its stops are the ones without Shift,
    so a trace along a side never strays inward. Further in, a corner counts from halfway between
    the centre and it, measured along that way, so a straight cut through a long clue slot stays
    straight. Going between the centre and a corner or a middle draws that spoke. Going between a
    corner and the middle of a side draws that half of the side, so a border can stop at the end of
    a cut, and half a cell can be boxed in. Without Shift, from corner to middle nothing is drawn
    yet.
  - **Line** has the centres of cells, the corners or the middles of sides, one sort per drag. Cells
    are joined when they share a corner, so a line goes slantwise. Middles are joined when their
    sides share an end. Otherwise two stops are joined when one cell has both. Where places of the
    sort meet at one point only, no stop lies within 0.28 of that point, so a path through it goes
    straight across: corners where cells touch only there, for centres; corners where sides of no
    one cell meet, for middles; and the centre of a cell with more than three corners, for corners
    and middles. In a gap a centre takes nothing, and a corner or a middle takes the nearest point
    of the rim.
  - **Line with Shift** has the stops of Border with Shift, so one line can run through centres,
    corners and middles.
  - **Line with Alt** does not trace while Alt is held, from the moment it is pressed. At every move
    it takes back the piece drawn since then and draws one straight piece from the last stop the
    trace reached, or the end at the press, to the end at the pointer. It draws stretch by stretch
    through the stops the piece runs exactly through, and those stretches are steps of the drag as
    traced ones are. The first stretch of the drag decides as a trace's does, whichever draws it. An
    end is the stop within 0.15 of it on a printed cell of the grid there, of any sort, or else a
    free point. Once Alt is let go the trace goes on from the piece's end; from a free end its first
    stretch is straight.
  - Two stops in a row with no link draw nothing, and the trace goes on from the second. Border is
    the exception once its drag has been at a corner: two stops on the rim of one cell, as after
    waiting inside it, are joined round that cell the shorter way, and of two equal ways the one
    past the corner whose name sorts first. The way depends on the two stops alone, so the way back
    takes it all back.

Both keep a stack of visited positions with the value each step replaced. Arriving at the position
before the last one pops the stack and puts that value back. Arriving anywhere else pushes. Because
stops depend only on the position, the way back always meets the same ones, as long as none is
missed. Looking at points along the path misses short stretches, and which ones depends on when the
pointer events came. So **work out where the path crosses from one stop to the next.** The
boundaries are straight lines, or circles around the corners for Line, and three values along a
straight piece of path give each crossing. The middle of the stretch between two crossings then
decides its stop. On an exact tie the name that sorts first wins.

Shift counts from the moment it is pressed until the drag ends. Alt and Ctrl count from the press.

```ts
interface Change { map: "grids" | "start" | "end" | "play" | "about"; key: string; before: unknown; after: unknown }
```

Every edit is one list of changes. There is no second way to change a design. A drag keeps its list
as a draft, shows it while the pointer is down and commits it once. On commit each key appears once,
with the value before the first and after the last step, and entries that change nothing are
dropped. The list applies as a whole or not at all. Undo writes the `before` values, redo the
`after` values.

What happens to marks that depend on something else:

| Edit                                | Result                                                                                                                                                                                                                                                                  |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A grid loses cells                  | Their marks keep their names and stay visible as marks off the grid                                                                                                                                                                                                     |
| A line of cells disappears entirely | Its clues are hidden and come back with the line. The status bar says how many                                                                                                                                                                                          |
| A cell's cuts change                | Texts and symbols on its parts move to the part that now holds their first slice, or to the cell when no cut is left. Two that meet both stay. Fills keep the slices they cover. All in the same change. A cut in End moves only End's marks, a cut in Start moves both |
| Part of an area is taken by another | The rest stays one area with its label                                                                                                                                                                                                                                  |
| A selection is moved                | One list that removes and inserts. What it lands on is replaced. One undo brings everything back                                                                                                                                                                        |
| A selection is copied               | It goes to the clipboard as a design of its own in the format of a file, with the grids it is on. A paste reads it as a file is read, and gives lines, areas and free marks new numbers                                                                                 |
| A selection cannot take a step      | It takes the nearest step that works for all of it, such as an upright triangle that cannot become a hanging one                                                                                                                                                        |
| A side or corner gets another name  | Its marks move along. This happens when the outline changes at a clue block. Where two lines become one, the border that has the name already stays, unless it was hidden                                                                                               |
| A grid is moved or gets other cells | Only `at` and `unit` change. No place gets another name, so no mark changes. A line to another grid is drawn anew, and a free mark stays where it is on the sheet                                                                                                       |
| A grid or a clue block is deleted   | The clue blocks of a grid go with it, and so does every mark in Start and End that touches one of them, also a line to another grid. Undo gives them back in their old order, as names depend on it                                                                     |
| A colour is changed everywhere      | One list with a new look for every mark in Start and End that has it, also inside patterns and two-colour paints, and for the paper of grids and clue blocks                                                                                                            |
| A ready-made tool is deleted        | Nothing happens to marks. A file keeps the names it uses                                                                                                                                                                                                                |

## 8. Drawing

### What lies above what

1. Paper
2. The wash of areas, fills and the backings of texts that fill their place: Start's, then End's
3. Printed dots, lines and frame
4. Start's outlines of areas, lines, borders, symbols
5. End's outlines of areas, lines, borders, symbols
6. Text: Start's, then End's

So a shaded cell in End never hides a clue, and a loop drawn in End is visible across the discs it
passes. Within a group the kinds go in the order given, then numbered marks by number, then places
by name. Select uses the same order from the top.

Each kind of each drawing is a group of its own in this list, and so are the washes and the
backings. A mark's `z` says how many of them it goes past: 1 lies above all of its own group, 2
above the next one as well, and −1 below its own group. It is 0 unless the author brought the mark
forward or sent it back. Of marks that come to lie between the same two groups those lie higher
whose own group does. Paper stays at the bottom. So a mark brought over another kind lies where a
mark of the next kind would still cover it, and what is drawn later needs no `z` to lie right. A
mark brought forward goes in one piece, with its wash or backing. One sent back takes them along
only once it goes below them.

**Bring forward** raises `z` until the mark lies over the next thing that its shape meets, and
**Send back** lowers it in the same way. The printed lines count as a thing, but not for borders and
marks on a side or corner, which take their place. On the way back to its own group a mark goes on
to 0 when nothing else lies between. Marks that go together and cover each other keep their order.

A backing of the sort `place` is paint on the cell or piece under its text, so **Auto** ink on that
cell shows on it as on a fill. Two such clues beside each other in a clue block leave 0.03 of a cell
more than a printed line between them. A text can be empty when it has such a backing: a clue of
which only the colour counts.

A symbol on a side interrupts the printed line or border beneath it, 0.05 of a cell beyond it on
either side, and keeps the other marks of its row that far off, unless its look says `join` or
`keep`. With `join` the line itself bends into the shape, as a notch does, in that line's ink and
width. Only shapes that are drawn as one stroke, such as the chevron, can join, and only while they
point across the side, within 30° of square to it. The line they bend is the border on top, or else
the printed line. A blank border leaves nothing to bend, and a symbol that cannot join interrupts
the line instead. A text on a side interrupts the line the same way, 0.05 of a cell beyond its
letters or its backing. A text on a corner, and a symbol there that does not `keep` the lines,
interrupt every printed line and border that meets at the corner, from the corner as far as the row
reaches along it and 0.05 of a cell beyond. A symbol and a text in a disc or a ring reach as far as
a circle around them, any other text as far as the box around its letters. Every border takes the
place of the printed line on its side, the frame included, and a `blank` one leaves the side empty.
The lines and the frame of a clue block count as printed lines. The inner side of a first clue slot
is the rim of the grid, so a border on the rim is drawn there once and takes the place of both
lines.

The outline of an area opens under every mark that interrupts the lines on a side or a corner of its
cells, and under every text with a halo in its cells or on their spots, 0.05 of a cell beyond each.
A text on a spot toward a corner keeps 0.06 of a cell clear of the marks on that corner. It moves
from its spot toward the middle of the cell until it does, and no further than the middle.

A text that `runsOn` keeps its size and is never wrapped. It begins 0.06 of a cell from the edge of
its cell or piece, on a line through the middle, and goes on the way it is turned, so at -90° it
begins at the lower edge and goes up. On a spot it begins where a single digit there would. A free
one begins at its point. It still belongs to its one cell, and the others don't know of it. In a row
with other marks, on a side and on a corner it shrinks as any text does.

A line is one stroke with round caps and joins through the points of its stops. A bulb is a disc of
radius 0.3 + 0.2 × width around its stop. A ring is a circle in the line's width that reaches 0.8 of
the way to the sides of the cell, so that a number has room in it, and never less than a bulb does.
The line stops at its rim. Over several stops both become a pill that turns with the line. An arrow
has two open arms, 40° off the line on either side, 0.75 of a bulb's radius plus the width long, and
a bar crosses the line at its stop, 0.8 of that radius to each side. In **Auto** ink a line takes
the ink that shows on everything it runs over.

### Updating

SVG, one element per mark, updated by key. Fills and borders that are one path each and look the
same share one path in each block of their grid, which lists their keys: they are most of the marks
on a dense grid, and tens of thousands of elements make the browser pause to collect them. Inside
each group, marks that sit on one place are divided into blocks of 10 × 10 cells so that a change
repaints little. Lines, areas and free marks are not divided. Panning and zooming set one CSS
transform on the wrapper. A group for marks with a `z` is made when the first one needs it.

What lies on one place of a grid or clue block is drawn as if that grid lay at the origin with cells
of size 1, and one CSS transform for each grid puts it where it is. Moving or sizing a grid sets
those transforms and draws only its lines and areas again, so that a full 100 × 100 grid can be
dragged. Lines, areas and free marks are drawn where they are on the sheet, below the marks of their
group that lie on one place.

Redraw the changed keys, and with them whatever takes its colour or visibility from the same cells:
text in **Auto** ink, lines under symbols and blank borders, and the row a mark stands in. A change
to a grid draws again what lies on the cells and clue slots that came, went or moved, as each step
of a pull is such a change. Another size or look of a grid, and a gap between its lines, draw
everything again.

Keep the drawing module behind four calls (`apply changes`, `set view`, `mark at a point`,
`dispose`) so that it can be replaced without touching tools.

### Measuring

Use a production build in Chromium at 1600 × 1000 with a synthetic pointer, one browser at a time.
Drag through 100 cells of a generated 50 × 50 grid where every cell has a fill, a number in **Auto**
ink and borders, with 50 areas across it. Count main-thread time for each move: the handler, plus
style, layout and paint of the next frame, without the wait for the frame to begin. Report the
median and the 95th percentile. The limits in Prototype 22 are for the median, and the 95th
percentile may be twice as long. The generator and the script live in the repository, so that a
later change can be compared.

The outline around a selection is drawn in paths of at most 50 marks each. One path around thousands
of them took Chromium seconds to show after a step of zoom, and the same outline in pieces a
fraction of that. It was still the most expensive thing on the sheet: with everything selected on
the 100 × 100 grid a step of zoom took 430 ms, and 25 ms without it. So an outline around about a
thousand marks or more is put away while the view moves, and is there again once it rests. A step of
moving thousands of marks draws them all anew and takes about 0.1 ms for each.

The page for export is one SVG, and it is the picture that is saved. Like the sheet it is kept as a
picture while it moves or zooms, and drawn sharp once it rests. The shadow of the page and the
squares behind it are an element of their own that is kept in the same way. Without that each move
of a full 100 × 100 page painted all of it and its shadow again, which took 120 ms.

What End adds is listed after every step, and what was found out about a mark is kept until that
mark, Start or a grid changes. Holding each of 20,000 marks against Start again took 60 ms of a
step.

**One step over the limit at 100 × 100 is the browser's own.** Chromium clears its memory now and
then, for the first time some seconds after a design was opened. With the 12,500 elements of that
sheet this takes about 85 ms at once. In about every second run of the speed test it fell into a
step that was measured, mostly one of zoom, which then took up to 160 ms, and once 259 ms. All other
moves, steps of zoom and undos stay below 100 ms. Fewer elements make it shorter, and less waste
with every move of the pointer makes it rarer.

A trial before this plan used another scene with 15,000 marks on an older laptop processor (Core
i7-8750H). Painting took 4.8 ms per move at the median and 11.6 ms at the 95th percentile this way,
against 26.8 and 28.8 ms when Vue draws the marks, as in Prototype 21. While zooming, one frame
followed the other after 7.5 ms against 210 ms.

## 9. Reading and writing files

- Text is stored exactly as typed. Keys are written in a stable order, numbers inside names compared
  as numbers. Running numbers and the numbers after `~` are written as 1, 2, 3 in that order, and
  looks and tools are numbered by first use. So a file does not show what was deleted or redrawn on
  the way, and saving twice gives the same bytes.
- Refuse a file, with the reason, when the format or version is unknown, a grid kind is unknown, a
  name is not a place of its grid, a reference has no target, or a number, also one inside a name,
  is not finite or beyond 1,000,000. Two spellings of one place would put two marks on it, so a name
  counts only in the one spelling the grid itself would give. Expand at most 250,000 cells, 5,000
  stacks of clues and 1,000 gaps in a grid. Refusing leaves the open design untouched.
- Raise `version` with every change that an older reader would get wrong. [Older files need not
  open](./prototype-22.md#9-files-rules-and-export) while there are prototypes.
- Nothing in a file is ever run, loaded from elsewhere or inserted as markup. The rules are parsed,
  and the text is built from the result.
- Every design that was changed here or opened from a file has an entry in this browser under its
  `id`, with a stamp that is new at every write. A tab that finds a stamp it does not know, because
  another tab has written since, goes on under a new `id` as a copy and says so. Looking and writing
  are one step for the browser. Nothing is overwritten and nothing is lost.
- The browser gets the marks as text, a few hundred at a time and while it is idle. Writing a file
  after every step would stop the drawing for 0.15 s at 50 × 50 and 0.6 s at 100 × 100, and handing
  over the marks as they are for 0.1 s. Opening such a design reads it as a file is read.
- A page that closes cannot wait for an answer. It hands over the design in one go, and the next tab
  that uses the list files it by the same rule. When a page was closed by a script within 0.4 s of a
  step, on a busy computer, one that asked for the stamp first lost that step about every other
  time, and one that hands over once in some 900.
- Opening a file whose `id` is already here shows the file. If the version in this browser is
  different, it stays in the list as a copy.

## 10. What has been tried

A throwaway test of about 400 lines put one implementation of the shared functions on squares, a
triangle hexagon with clues in three directions, a 2 × 2 × 2 block shown as two layers, and the
unfolded surface of a cube.

![The same strokes on four kinds of grid](./images/geometry.png)

| On                    | What ran                                                                                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All four kinds        | Shared sides and neighbours, fill, border with backing up, outline of a group, straight lines of cells                                                         |
| Squares and triangles | Gaps, clue blocks with fill and border in them, a cut and its parts, diagonal lines, arrow keys, listing cells, pulling a side, moving places, comparing areas |
| Not tried             | Text, areas and lines as stored marks, real pointer events, rendering speed of this model, hexagons, merged cells                                              |

Then a reviewer tried to break it, with 147 further checks and 250,000 random pointer paths on
eleven kinds of grid and block. Hexagons went in with forty lines and no change to anything else.
The tracing rule, the names in clue blocks and the writing of files did not survive, and this
document has the repaired versions:

| Repaired                         | Evidence                                                                                                                                                                                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trace by position only           | 66,000 random paths on eight kinds of grid and three of clue block, half of them with Shift. Out and back they leave nothing, and split into other pointer events they give the same borders. 25 border routes from Prototype 21's tests give the same result as there |
| Clue blocks by line and slot     | On 150 squares, triangles and hexagons with random notches every line has one name from either side. A border between two stacks stays there when rows are added                                                                                                       |
| Stacks that collide are left out | 120 random notched outlines                                                                                                                                                                                                                                            |

None of this replaces the tests of the application. What it all taught:

1. Judge backing up on **positions, not on marks**. Going along a side one way and back marks the
   same side twice, and comparing marks leaves the last piece behind.
2. A corner's position depends on the cell it is seen from. Gaps need this, and so would a fold.
3. A drag may begin on or just outside the rim, where there is no cell. Look 0.2 cell around.
4. A trace that remembers where it was cannot be walked back, because reaching a corner and leaving
   it happen at different distances. The middle of a side has to be a stop of its own.
5. Looking at points along a path misses short stretches, so the way back can differ from the way
   out. Work the crossings out.
6. Near a corner a line must belong to no cell, or every diagonal also catches a neighbour.
7. Clue blocks for three directions collide unless each gets its own sides of the outline.
8. On triangles "the next cell to the right" must follow the line, or half the cells are skipped.
9. An upright triangle cannot move onto a hanging one.
10. At the exact centre of a cell no slice contains the pointer. Decide it, or the search never
    ends. On a cut from the centre, rounding can leave a point outside both slices beside it. A
    point on a cut belongs to the slice after it.
11. With Shift the middle of a side has to give way to the cuts from the centre to its corners. A
    simulated hand that misses its points by 0.05, 0.08 and 0.11 got the cut it aimed for on squares
    and triangles 94, 74 and 53% of the time with the plain rule and 97, 80 and 59% with this one.
    Beside a cut from a triangle's corner to its centre it allows 0.09 instead of 0.075, and a wider
    reach than 0.2 no longer costs diagonal cuts anything.
12. In a gap or beside a clue block the nearest cell also changes on lines that are no side of the
    cells there: the sides of the cells around, and the rim of the grid where the space before a
    clue slot ends. Splitting a path only at its own cell's sides gave another result for about one
    path in 2,000, depending on how the movement was split into pointer events.
