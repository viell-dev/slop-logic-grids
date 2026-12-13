/** A cell's color in an answer or a fixed color clue. */
export type Color = "blue" | "yellow";

/** Whether the shared side of two neighboring cells is open or carries a border. */
export type EdgeState = "open" | "border";

/** A cell ID with its color: `[cell, color]`. */
export type CellColor = [cell: number, color: Color];

/**
 * A shared side identified by its two cells, lower ID first: `[a, b, state]`. The pair is the
 * edge's only identity, so a puzzle or answer can mention each edge once.
 */
export type EdgeValue = [a: number, b: number, state: EdgeState];

/** Which kinds of answer variables a puzzle asks for: cell colors, edge states, or both. */
export type AnswerMode = "colors" | "borders" | "both";

/** A color relation between two neighboring cells. */
export type Relation = "same" | "different";

/**
 * A color relation clue on a shared side, lower cell ID first: `[a, b, relation]`. It constrains
 * the two cells' colors whatever the side's edge state, so a side may carry a relation clue and an
 * edge clue at once.
 */
export type RelationClue = [a: number, b: number, relation: Relation];

/**
 * A cell of a region shape template: `[x, y]`, measured right and down from the top left of the
 * template's own 8 by 8 grid. Template cells are independent of board cell IDs and holes.
 */
export type ShapeCell = [x: number, y: number];

/**
 * A template every region must match. `cells` lists 1 to 64 distinct cells, in any order, that
 * connect through shared sides. Gaps and enclosed holes are allowed. A region matches when it
 * equals the template moved anywhere and turned by any number of quarter turns, without flipping it.
 */
export interface RegionShape {
  cells: ShapeCell[];
  /** The orientations a region may take: `"rotations"` allows the four quarter turns. */
  transformations: "rotations";
}

/** The rules of a version 1 or 2 puzzle. */
export interface Rules {
  /** Cells sharing a side must have opposite colors, whatever the edge between them. */
  alternate: boolean;
  /** Every connected region must contain exactly this many cells; `null` disables the rule. */
  regionSize: number | null;
  regionShape?: never;
  runs?: never;
}

/** The rules of a version 3 puzzle, which adds the region shape rule. */
export interface RulesV3 {
  /** Cells sharing a side must have opposite colors, whatever the edge between them. */
  alternate: boolean;
  /**
   * Every connected region must contain exactly this many cells; `null` disables the rule. It
   * applies independently of `regionShape`.
   */
  regionSize: number | null;
  /** Every connected region must match this template; `null` disables the rule. */
  regionShape: RegionShape | null;
  runs?: never;
}

/**
 * The clue for one row or column: the lengths of its maximal stretches of ink, in reading order.
 * `null` leaves the line unrestricted, and `[]` requires background on every active cell of it.
 * Otherwise it lists 1 to 8 lengths from 1 to 8 in versions 4 to 10, or 1 to 25 lengths from 1 to
 * 25 in version 14, independently of the board size, so a clue that cannot fit its line remains
 * representable.
 */
export type RunLine = number[] | null;

/**
 * Run clues beside the board. `ink` names the color that forms runs and the other color is the
 * background. Rows read left to right and columns top to bottom; a hole breaks a stretch.
 */
export interface Runs {
  ink: Color;
  /** One clue per row, top to bottom: `height` entries. */
  rows: RunLine[];
  /** One clue per column, left to right: `width` entries. */
  columns: RunLine[];
}

/** The rules of a version 4 puzzle, which adds run clues to version 3. */
export interface RulesV4 {
  /** Cells sharing a side must have opposite colors, whatever the edge between them. */
  alternate: boolean;
  /**
   * Every connected region must contain exactly this many cells; `null` disables the rule. It
   * applies independently of `regionShape`.
   */
  regionSize: number | null;
  /** Every connected region must match this template; `null` disables the rule. */
  regionShape: RegionShape | null;
  /** Row and column run clues; `null` disables the rule. Borders-only puzzles must use `null`. */
  runs: Runs | null;
}

/** The fields every puzzle version shares. */
interface PuzzleFields {
  title: string;
  /**
   * Optional written advice from the author, in reveal order, in every version. When present it
   * holds 1 to `MAX_AUTHOR_HINTS` plain-text hints that each pass `authorHintProblem`, kept exactly
   * as written, repeats included. A puzzle without hints omits the field. The engine ignores it: it
   * never changes solving, checking, or mechanical hints.
   */
  authorHints?: string[];
  width: number;
  height: number;
  /** Cell IDs removed from the board. */
  holes: number[];
  /** Fixed color clues. */
  colors: CellColor[];
  /** Fixed edge clues. */
  edges: EdgeValue[];
}

/**
 * Version 1 of the portable puzzle file. Every active cell's color and every internal edge's state
 * are answer variables, as in a version 2 puzzle whose `answerMode` is `"both"`. See the package
 * README for its semantics.
 */
export interface PuzzleV1 extends PuzzleFields {
  version: 1;
  answerMode?: never;
  relations?: never;
  areas?: never;
  differences?: never;
  shapes?: never;
  counts?: never;
  chains?: never;
  tileRuns?: never;
  rules: Rules;
}

/** Version 2 of the portable puzzle file, which adds answer modes and color relation clues. */
export interface PuzzleV2 extends PuzzleFields {
  version: 2;
  answerMode: AnswerMode;
  /** Fixed color relation clues, at most one per shared side. */
  relations: RelationClue[];
  areas?: never;
  differences?: never;
  shapes?: never;
  counts?: never;
  chains?: never;
  tileRuns?: never;
  rules: Rules;
}

/** Version 3 of the portable puzzle file, which adds the region shape rule to version 2. */
export interface PuzzleV3 extends PuzzleFields {
  version: 3;
  answerMode: AnswerMode;
  /** Fixed color relation clues, at most one per shared side. */
  relations: RelationClue[];
  areas?: never;
  differences?: never;
  shapes?: never;
  counts?: never;
  chains?: never;
  tileRuns?: never;
  rules: RulesV3;
}

/** Version 4 of the portable puzzle file, which adds row and column run clues to version 3. */
export interface PuzzleV4 extends PuzzleFields {
  version: 4;
  answerMode: AnswerMode;
  /** Fixed color relation clues, at most one per shared side. */
  relations: RelationClue[];
  areas?: never;
  differences?: never;
  shapes?: never;
  counts?: never;
  chains?: never;
  tileRuns?: never;
  rules: RulesV4;
}

/**
 * An area clue: `[cell, size]`. The connected region containing the active cell `cell` must have
 * exactly `size` active cells, counting `cell` itself. Sizes run from 1 to 64 whatever the board
 * size, so a clue that cannot fit remains representable.
 */
export type AreaClue = [cell: number, size: number];

/** Version 5 of the portable puzzle file, which adds area clues to version 4. */
export interface PuzzleV5 extends PuzzleFields {
  version: 5;
  answerMode: AnswerMode;
  /** Fixed color relation clues, at most one per shared side. */
  relations: RelationClue[];
  /**
   * Area clues, at most one per cell, in any order. A colors-only puzzle has no regions, so its
   * list must be empty.
   */
  areas: AreaClue[];
  differences?: never;
  shapes?: never;
  counts?: never;
  chains?: never;
  tileRuns?: never;
  rules: RulesV4;
}

/**
 * A size difference clue on a shared side, lower cell ID first: `[a, b, difference]`. The regions
 * containing the two cells must differ in size by exactly `difference` active cells. A positive
 * difference therefore requires two different regions. Zero allows one region containing both
 * cells or two regions of equal size. The clue is independent of the side's edge clue and color
 * relation clue. Differences run from 0 to 63 whatever the board size.
 */
export type DifferenceClue = [a: number, b: number, difference: number];

/** Version 6 of the portable puzzle file, which adds size difference clues to version 5. */
export interface PuzzleV6 extends PuzzleFields {
  version: 6;
  answerMode: AnswerMode;
  /** Fixed color relation clues, at most one per shared side. */
  relations: RelationClue[];
  /** Area clues, at most one per cell, in any order. Empty in a colors-only puzzle. */
  areas: AreaClue[];
  /**
   * Size difference clues, at most one per shared side, in any order. A colors-only puzzle has no
   * regions, so its list must be empty.
   */
  differences: DifferenceClue[];
  shapes?: never;
  counts?: never;
  chains?: never;
  tileRuns?: never;
  rules: RulesV4;
}

/**
 * A shape clue: `[cell, shape]`. The connected region containing the active cell `cell` must match
 * `shape` by the same rule as `rules.regionShape`: equal to the template moved anywhere and turned
 * by any number of quarter turns, never flipped. The cell may be anywhere in the region; it fixes
 * neither the template's origin nor its orientation. Regions without a shape clue are unrestricted
 * by it, and several clues in one region must all match it.
 */
export type ShapeClue = [cell: number, shape: RegionShape];

/** Version 7 of the portable puzzle file, which adds shape clues to version 6. */
export interface PuzzleV7 extends PuzzleFields {
  version: 7;
  answerMode: AnswerMode;
  /** Fixed color relation clues, at most one per shared side. */
  relations: RelationClue[];
  /** Area clues, at most one per cell, in any order. Empty in a colors-only puzzle. */
  areas: AreaClue[];
  /** Size difference clues, at most one per shared side, in any order. Empty in colors mode. */
  differences: DifferenceClue[];
  /**
   * Shape clues, at most one per cell, in any order. A colors-only puzzle has no regions, so its
   * list must be empty.
   */
  shapes: ShapeClue[];
  counts?: never;
  chains?: never;
  tileRuns?: never;
  rules: RulesV4;
}

/** Where a count clue looks: a whole row or column, or a drawn path of cells. */
export type CountTarget =
  | {
      kind: "row" | "column";
      /** The zero-based row (top to bottom) or column (left to right). */
      index: number;
    }
  | {
      kind: "path";
      /**
       * 2 to 64 distinct active cells in drawing order, each sharing a side with the next. The order
       * and direction are kept as drawn but never change which cells count.
       */
      cells: number[];
    };

/**
 * How a count clue is drawn. A row or column label sits at the `"start"` (left or top) or `"end"`
 * (right or bottom) of its line, and a path is drawn `"solid"` or `"dashed"`. The display never
 * changes the cells a clue counts or the answer.
 */
export type CountDisplay = "start" | "end" | "solid" | "dashed";

/**
 * A count clue: exactly `count` of the target's active cells have `color` in the answer. A row or
 * column counts its active cells and skips holes. The count runs from 0 to 64 whatever the target's
 * size, so a number too large for its target remains representable.
 */
export interface CountClue {
  color: Color;
  count: number;
  target: CountTarget;
  display: CountDisplay;
}

/**
 * Version 8 of the portable puzzle file, which adds count clues to version 7. Every other field
 * keeps its version 7 meaning.
 */
export interface PuzzleV8 extends Omit<PuzzleV7, "version" | "counts"> {
  version: 8;
  /**
   * Count clues, at most 64, in their file order. Clues may overlap, repeat or contradict. A
   * borders-only puzzle has no color answers, so its list must be empty.
   */
  counts: CountClue[];
  chains?: never;
}

/** Whether a path condition needs every step to match (`"all"`) or at least one (`"any"`). */
export type ChainJoin = "all" | "any";

/** How a path condition is drawn. The display never changes its meaning or the answer. */
export type ChainDisplay = "solid" | "dashed";

/**
 * A path condition. `cells` lists 2 to 64 distinct active cells in drawing order, each sharing a
 * side with the next. `steps` has one comparison per consecutive pair: `steps[i]` matches when the
 * answer colors of `cells[i]` and `cells[i + 1]` are equal (`"same"`) or unequal (`"different"`).
 * The step results combine with `join`, and `negate` inverts that single result once; the clue
 * holds when the final result is true. Steps ignore the side's edge state and any relation clue on
 * it. Order is kept as written: reversing `cells` and `steps` together keeps the meaning.
 */
export interface ChainClue {
  cells: number[];
  steps: Relation[];
  join: ChainJoin;
  negate: boolean;
  display: ChainDisplay;
}

/**
 * Version 9 of the portable puzzle file, which adds path conditions to version 8. Every other field
 * keeps its version 8 meaning.
 */
export interface PuzzleV9 extends Omit<PuzzleV8, "version" | "chains"> {
  version: 9;
  /**
   * Path conditions, at most 64, in their file order. Conditions may overlap, cross, repeat or
   * contradict. A borders-only puzzle has no color answers, so its list must be empty.
   */
  chains: ChainClue[];
}

/**
 * An ink of a tile palette. `id` is an integer from 1 to 8 that tiles refer to, and `color` is `#`
 * followed by exactly six hexadecimal digits in either case, kept as written. Different inks may
 * share a color; only the ID identifies an ink.
 */
export interface TileInk {
  id: number;
  color: string;
}

/**
 * A whole square tile. `id` is one uppercase ASCII letter from `A` to `Z`, the value a cell takes.
 * A `"solid"` tile fills the square with one ink. A split tile divides the square along a diagonal
 * into two triangles of different inks: `"rising"` (`/`) puts `top` at the upper left and `"falling"`
 * (`\`) puts `top` at the upper right, with `bottom` in the opposite triangle. Inks are referred to
 * by ID, so changing an ink's color never changes a tile's value.
 */
export type Tile =
  | { id: string; kind: "solid"; ink: number }
  | { id: string; kind: "rising" | "falling"; top: number; bottom: number };

/** How a tile fills its square: one ink, or two inks divided along either diagonal. */
export type TileKind = Tile["kind"];

/**
 * A cell's value in a tile puzzle: a tile ID (one uppercase ASCII letter from `A` to `Z`) or `"."`
 * for background, which is distinct from a solid tile of any color, from an undecided cell and from
 * a hole.
 */
export type TileValue = string;

/** A cell ID with its tile value: `[cell, value]`. */
export type CellTile = [cell: number, value: TileValue];

/**
 * One run of a tile clue: `length` consecutive cells (1 to 8 in version 10, 1 to 25 in version 14)
 * holding the tile `tile`.
 */
export type TileRun = [length: number, tile: string];

/**
 * The clue for one row or column of a tile puzzle: its maximal runs of one tile in reading order.
 * `null` leaves the line unrestricted and `[]` requires background on every active cell. Otherwise
 * it lists 1 to 8 runs in version 10, or 1 to 25 in version 14, whatever the board size. Runs of the
 * same tile need at least one background cell or hole between them; runs of different tiles may
 * touch.
 */
export type TileLine = TileRun[] | null;

/**
 * The multicolor run layer of a version 10 or 14 puzzle, which replaces the two-color layer. Every
 * active cell takes one value: background or one of `tiles`.
 */
export interface TileRuns {
  /** The background's color, in the same notation as an ink's. */
  background: string;
  /** The palette's inks, at least one, with distinct IDs, in file order. Order carries no meaning. */
  inks: TileInk[];
  /** The tiles, at least one, with distinct IDs, in file order. Order carries no meaning. */
  tiles: Tile[];
  /** Fixed values on distinct active cells, in file order. */
  fixed: CellTile[];
  /** One clue per row, top to bottom: `height` entries. */
  rows: TileLine[];
  /** One clue per column, left to right: `width` entries. */
  columns: TileLine[];
}

/**
 * Version 10 of the portable puzzle file, which adds tile runs to version 9. With `tileRuns` set,
 * the puzzle's color answers are tile values instead of two colors, and the two-color fields
 * (`colors`, `relations`, `counts`, `chains`, `rules.alternate` and `rules.runs`) must be inactive.
 * Every other field keeps its version 9 meaning.
 */
export interface PuzzleV10 extends Omit<PuzzleV9, "version" | "tileRuns"> {
  version: 10;
  /** The tile layer, or `null` to keep the two-color rules. A borders-only puzzle must use `null`. */
  tileRuns: TileRuns | null;
}

/**
 * Version 14 of the portable puzzle file: the fields and meaning of version 10 on larger boards.
 * `width` and `height` are each 1 to 25, so cell IDs run up to 624, and a row or column clue of
 * `rules.runs` or `tileRuns` lists up to 25 runs, each 1 to 25 long. Every other limit is version
 * 10's, including the 8 by 8 shape grid, region sizes and area clues up to 64, size differences up
 * to 63, and counts and paths up to 64. Versions 11 to 13 are digit puzzles, so the color and region
 * family continues here.
 */
export interface PuzzleV14 extends Omit<PuzzleV10, "version"> {
  version: 14;
}

/**
 * A color and region puzzle file of any supported version, 1 to 10 or 14, distinguished by
 * `version`.
 */
export type Puzzle =
  | PuzzleV1
  | PuzzleV2
  | PuzzleV3
  | PuzzleV4
  | PuzzleV5
  | PuzzleV6
  | PuzzleV7
  | PuzzleV8
  | PuzzleV9
  | PuzzleV10
  | PuzzleV14;

/** A cell ID with its digit: `[cell, digit]`. */
export type CellDigit = [cell: number, digit: number];

/** The size of each box of a digit puzzle, in cells. */
export interface DigitBoxes {
  width: number;
  height: number;
}

/**
 * The rules of a version 11 digit puzzle. Every row and column always holds each digit once.
 */
export interface DigitRulesV11 {
  /**
   * The boxes that must also hold each digit once: 2 by 2 on a 4 by 4 board and 3 by 3 on a 9 by 9
   * board, or `null` for rows and columns only.
   */
  boxes: DigitBoxes | null;
  /** Version 11 has no custom groups. */
  groups?: never;
  /** Version 11 has no shading. */
  shading?: never;
}

/**
 * The rules of a version 12 digit puzzle: those of version 11 plus custom groups of cells whose
 * digits must all differ.
 */
export interface DigitRulesV12 {
  /** As in version 11. */
  boxes: DigitBoxes | null;
  /**
   * Up to 64 groups in file order, numbered from 1 in that order. Each group lists 2 to `width`
   * distinct cell IDs, in file order, whose digits must all differ. A group of `width` cells
   * therefore holds every digit once; a shorter group may omit any digits. Cells need not touch,
   * may belong to several groups, and groups need not cover the board. Repeating a group, or
   * listing its cells in another order, does not change the answers.
   */
  groups: number[][];
  /** Version 12 has no shading. */
  shading?: never;
}

/**
 * Run clues for shaded cells beside a digit board of side N, and how shading relates to digits.
 *
 * Each line clue is `null` for no clue, `[]` for a line with no shaded cell, or 1 to N run lengths
 * from 1 to N in reading order: rows left to right and columns top to bottom. Adjacent runs are
 * separated by at least one unshaded cell. A clue that cannot fit its line stays valid and leaves
 * the puzzle without an answer.
 */
export interface DigitShading {
  /** One clue per row, top to bottom: N entries. */
  rows: RunLine[];
  /** One clue per column, left to right: N entries. */
  columns: RunLine[];
  /**
   * The digits that are shaded, as 1 to N distinct digits from 1 to N in file order: a cell is
   * shaded exactly when its digit is one of them, and the answer has nothing else to give. `null`
   * makes shading an independent answer, one extra shaded-or-clear choice per cell.
   */
  digits: number[] | null;
}

/** The rules of a version 13 digit puzzle: those of version 12 plus optional shading run clues. */
export interface DigitRulesV13 {
  /** As in version 11. */
  boxes: DigitBoxes | null;
  /** As in version 12. */
  groups: number[][];
  /** Run clues for shaded cells, or `null` for an ordinary digit puzzle. */
  shading: DigitShading | null;
}

/** The rules of a digit puzzle of any version, distinguished by `groups` and `shading`. */
export type DigitRules = DigitRulesV11 | DigitRulesV12 | DigitRulesV13;

/** The fields every digit puzzle version shares. */
interface DigitPuzzleFields {
  /** Up to 100 characters, as for every other version. */
  title: string;
  /**
   * Optional written advice from the author, in reveal order, in every version. When present it
   * holds 1 to `MAX_AUTHOR_HINTS` plain-text hints that each pass `authorHintProblem`, kept exactly
   * as written, repeats included. A puzzle without hints omits the field. The engine ignores it: it
   * never changes solving, checking, or mechanical hints.
   */
  authorHints?: string[];
  /** 4 or 9, equal to `height`. */
  width: 4 | 9;
  /** 4 or 9, equal to `width`. */
  height: 4 | 9;
  /**
   * Fixed digits on distinct cells, numbered from 0 in row-major order, in file order. Givens may
   * repeat a digit within a row, column, box or group; such a puzzle is valid and has no answer.
   */
  givens: CellDigit[];
}

/**
 * Version 11 of the portable puzzle file: a square grid of digits that is independent of the color
 * and region family. Every row and column, and every box when `rules.boxes` is set, must hold each
 * digit from 1 to `width` exactly once.
 */
export interface DigitPuzzleV11 extends DigitPuzzleFields {
  version: 11;
  rules: DigitRulesV11;
}

/**
 * Version 12 of the digit puzzle file: version 11 with a required `rules.groups` list of custom
 * groups whose digits must all differ.
 */
export interface DigitPuzzleV12 extends DigitPuzzleFields {
  version: 12;
  rules: DigitRulesV12;
}

/**
 * Version 13 of the digit puzzle file: version 12 with a required `rules.shading`, run clues for
 * shaded cells or `null`.
 */
export interface DigitPuzzleV13 extends DigitPuzzleFields {
  version: 13;
  rules: DigitRulesV13;
}

/** A digit puzzle of any supported version, 11 to 13, distinguished by `version`. */
export type DigitPuzzle = DigitPuzzleV11 | DigitPuzzleV12 | DigitPuzzleV13;

/** Any puzzle document this package reads: a color and region puzzle or a digit puzzle. */
export type PuzzleDocument = Puzzle | DigitPuzzle;

/**
 * A complete assignment of the puzzle's answer variables, givens included: every active cell's
 * color and every internal edge's state, each list sorted by ascending IDs. Both lists are always
 * present; the list for a kind of variable the puzzle's answer mode disables must be empty.
 *
 * A puzzle with tile runs replaces colors with `tiles`: `colors` is empty and `tiles` gives every
 * active cell's value, fixed cells included, in ascending cell order. Every other answer omits
 * `tiles`.
 *
 * An answer to a digit puzzle has empty `colors` and `edges` and lists every cell's digit, givens
 * included, in `digits` in ascending cell order. Every other answer omits `digits`.
 *
 * An answer to a version 13 puzzle whose shading has `digits: null` also lists its shaded cells in
 * `shaded`, in strictly increasing order; every other cell is clear, and `[]` shades none. Every
 * other answer omits `shaded`, including one whose shading follows from its digits.
 */
export interface Answer {
  colors: CellColor[];
  edges: EdgeValue[];
  tiles?: CellTile[];
  digits?: CellDigit[];
  shaded?: number[];
}

export interface SolveRequest {
  op: "solve";
  puzzle: PuzzleDocument;
  /** Search node budget. When it runs out before the search finishes, the result is inconclusive. */
  limit?: number;
}

export interface CheckRequest {
  op: "check";
  puzzle: PuzzleDocument;
  answer: Answer;
}

/**
 * Asks for one explained step from a digit puzzle's current play state: the givens plus the
 * player's `entries`. Pencil marks are not part of the request.
 */
export interface HintRequest {
  op: "hint";
  /**
   * A digit puzzle of any version. Hints are unavailable for a version 13 puzzle with shading; one
   * whose `shading` is `null` gets hints as in version 12.
   */
  puzzle: DigitPuzzle;
  /**
   * The player's entries only, in any order: each on the board, on a distinct cell without a
   * given, with a digit from 1 to the board's side. Givens are read from the puzzle.
   */
  entries: CellDigit[];
  /** Search node budget, validated and defaulted as for a solve request. */
  limit?: number;
}

export type Request = SolveRequest | CheckRequest | HintRequest;

export type SolveStatus = "none" | "unique" | "multiple" | "inconclusive";

export interface SolveResponse {
  status: SolveStatus;
  /** Up to two distinct answers; see the README for the count each status carries. */
  solutions: Answer[];
}

export interface ValidResponse {
  status: "valid";
}

export interface InvalidResponse {
  status: "invalid";
  message: string;
}

/** The request could not be processed because it was malformed. */
export interface ErrorResponse {
  status: "error";
  message: string;
}

export type CheckResponse = ValidResponse | InvalidResponse;

/**
 * How a hint's digit follows from the current board:
 *
 * - `naked-single`: the cell has no other possible digit.
 * - `hidden-single`: the digit has no other possible cell in a full row, column, box or group.
 * - `contradiction`: assuming the cell's only other candidate forces a short chain of placements
 *   that ends in a contradiction.
 */
export type HintTechnique = "naked-single" | "hidden-single" | "contradiction";

/**
 * Why no hint was given:
 *
 * - `complete`: every cell is filled and the board has no conflict.
 * - `conflict`: two digits clash in a row, column, box or group.
 * - `impossible`: no clash is visible, but the current board has no completion.
 * - `stuck`: the board has a completion, but the supported techniques found no step. It does not
 *   mean no logical step exists.
 * - `limit`: the search budget ran out before the result was known.
 */
export type NoHintReason = "complete" | "conflict" | "impossible" | "stuck" | "limit";

/** One digit for one empty cell, with a player-facing explanation of why it is forced. */
export interface HintStepResponse {
  status: "hint";
  /** An empty cell of the requesting board: neither a given nor an entry. */
  cell: number;
  /** A digit from 1 to the board's side. */
  digit: number;
  technique: HintTechnique;
  message: string;
}

/** The board was left untouched; `message` explains why to the player. */
export interface NoHintResponse {
  status: "no-hint";
  reason: NoHintReason;
  message: string;
}

/** A hint request's result other than an error. */
export type HintResponse = HintStepResponse | NoHintResponse;

export type Response = SolveResponse | CheckResponse | HintResponse | ErrorResponse;
