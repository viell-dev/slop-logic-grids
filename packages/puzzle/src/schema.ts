import { Schema } from "effect";
import { authorHintProblem, MAX_AUTHOR_HINTS } from "./author-hints.ts";
import { HINTS_UNAVAILABLE_WITH_SHADING } from "./hints.ts";
import { areNeighbors } from "./topology.ts";
import type {
  Answer,
  AnswerMode,
  AreaClue,
  CellColor,
  ChainClue,
  CheckRequest,
  CountClue,
  CountTarget,
  CellDigit,
  DifferenceClue,
  DigitPuzzle,
  DigitShading,
  EdgeValue,
  HintRequest,
  HintTechnique,
  NoHintReason,
  Puzzle,
  PuzzleDocument,
  RegionShape,
  RelationClue,
  Request,
  Response,
  Runs,
  ShapeClue,
  SolveRequest,
  CellTile,
  Tile,
  TileKind,
  TileLine,
  TileRun,
  TileRuns,
} from "./types.ts";

/**
 * Every color and region puzzle file version this package reads, oldest first. Versions 11 to 13
 * are digit puzzles, so the family continues at version 14.
 */
export const PUZZLE_VERSIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14] as const satisfies readonly Puzzle["version"][];
/** The newest color and region puzzle file version, which new color and region puzzles use. */
export const PUZZLE_VERSION = 14;
/** Every digit puzzle file version this package reads, a separate family from the others. */
export const DIGIT_PUZZLE_VERSIONS = [11, 12, 13] as const satisfies readonly DigitPuzzle["version"][];
/**
 * The newest digit puzzle file version. A puzzle with shading needs it; custom groups need version
 * 12 or later.
 */
export const DIGIT_PUZZLE_VERSION = 13;
/** Every puzzle document version this package reads, oldest first, digit puzzles included. */
export const DOCUMENT_VERSIONS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
] as const satisfies readonly PuzzleDocument["version"][];
/** The sides a digit puzzle's square board may have. */
export const DIGIT_SIZES = [4, 9] as const satisfies readonly DigitPuzzle["width"][];
/** The only boxes each digit board size allows, besides `null`. */
export const DIGIT_BOXES = {
  4: { width: 2, height: 2 },
  9: { width: 3, height: 3 },
} as const satisfies Record<DigitPuzzle["width"], { width: number; height: number }>;
/** The largest digit any digit puzzle may hold. */
export const MAX_DIGIT = 9;
/** The most custom groups one version 12 digit puzzle may have. */
export const MAX_DIGIT_GROUPS = 64;
/** The fewest cells a custom group may list; the most is the board's side. */
export const MIN_DIGIT_GROUP_CELLS = 2;
export const ANSWER_MODES = ["colors", "borders", "both"] as const satisfies readonly AnswerMode[];
/** The longest side of a version 14 board, and so of any color and region board. */
export const MAX_DIMENSION = 25;
/** The longest side of a board in versions 1 to 10, which keep their original limit. */
export const LEGACY_MAX_DIMENSION = 8;
export const MAX_REGION_SIZE = 64;
export const MAX_TITLE_LENGTH = 100;
/** The most runs one row or column clue may list in version 14, whatever the board size. */
export const MAX_RUNS_PER_LINE = 25;
/** The longest run a version 14 clue may name, whatever the board size. */
export const MAX_RUN_LENGTH = 25;
/** The run limits of versions 4 to 10, which keep the limits they were written with. */
const LEGACY_MAX_RUNS_PER_LINE = 8;
const LEGACY_MAX_RUN_LENGTH = 8;
/** The largest size difference a clue may name, whatever the board size. */
export const MAX_DIFFERENCE = MAX_REGION_SIZE - 1;
/** The most count clues one puzzle may have. */
export const MAX_COUNTS = 64;
/** The largest number a count clue may give, whatever the size of its target. */
export const MAX_COUNT = 64;
/** The fewest and most cells a count clue's or path condition's path may name. */
export const MIN_PATH_CELLS = 2;
export const MAX_PATH_CELLS = 64;
/** The most path conditions one puzzle may have, in addition to its count clues. */
export const MAX_CHAINS = 64;
/** The most inks a tile palette may have; ink IDs run from 1 to this number. */
export const MAX_INKS = 8;
/** The most tiles a puzzle may have, one per tile ID from `A` to `Z`. */
export const MAX_TILES = 26;
/** The tile value of a background cell, which never forms a run. */
export const TILE_BACKGROUND = ".";
/** The kinds of tile, in the order an editor offers them. */
export const TILE_KINDS = ["solid", "rising", "falling"] as const satisfies readonly TileKind[];

const CellIdSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0, { message: "Expected a cell ID (an integer of at least 0)" }),
);

const ColorSchema = Schema.Literals(["blue", "yellow"]);
const EdgeStateSchema = Schema.Literals(["open", "border"]);
const RelationSchema = Schema.Literals(["same", "different"]);
const AnswerModeSchema = Schema.Literals(ANSWER_MODES);

export const CellColorSchema = Schema.Tuple([CellIdSchema, ColorSchema]);
export const EdgeValueSchema = Schema.Tuple([CellIdSchema, CellIdSchema, EdgeStateSchema]);
export const RelationClueSchema = Schema.Tuple([CellIdSchema, CellIdSchema, RelationSchema]);

/**
 * The size limits a color and region version reads with. Everything else about a board, such as
 * cell IDs, adjacency and lines, follows from its width and height whatever the limits.
 */
interface BoardLimits {
  readonly maxDimension: number;
  readonly maxRunLength: number;
  readonly maxRunsPerLine: number;
}

/** Versions 1 to 10. */
const LEGACY_LIMITS: BoardLimits = {
  maxDimension: LEGACY_MAX_DIMENSION,
  maxRunLength: LEGACY_MAX_RUN_LENGTH,
  maxRunsPerLine: LEGACY_MAX_RUNS_PER_LINE,
};

/** Version 14. */
const LARGE_LIMITS: BoardLimits = {
  maxDimension: MAX_DIMENSION,
  maxRunLength: MAX_RUN_LENGTH,
  maxRunsPerLine: MAX_RUNS_PER_LINE,
};

const dimensionSchema = ({ maxDimension }: BoardLimits) =>
  Schema.Int.check(
    Schema.isBetween(
      { minimum: 1, maximum: maxDimension },
      { message: `Expected an integer from 1 to ${maxDimension}` },
    ),
  );

const TitleSchema = Schema.String.check(
  Schema.makeFilter<string>((title) =>
    !title.isWellFormed()
      ? "The title contains an unpaired surrogate"
      : [...title].length > MAX_TITLE_LENGTH
        ? `The title is longer than ${MAX_TITLE_LENGTH} characters`
        : undefined,
  ),
);

/** One written hint; `authorHintProblem` describes the rules. */
const AuthorHintSchema = Schema.String.check(
  Schema.makeFilter<string>((text) => authorHintProblem(text) ?? undefined),
);

/**
 * The optional `authorHints` of every version: 1 to `MAX_AUTHOR_HINTS` hints in reveal order. A
 * puzzle without hints omits the field rather than writing an empty list.
 */
const AuthorHintsSchema = Schema.optionalKey(
  Schema.Array(AuthorHintSchema).check(
    Schema.makeFilter<ReadonlyArray<string>>((hints) =>
      hints.length === 0
        ? "Expected at least one hint; omit authorHints when there are none"
        : hints.length > MAX_AUTHOR_HINTS
          ? `Expected at most ${MAX_AUTHOR_HINTS} hints, but found ${hints.length}`
          : undefined,
    ),
  ),
);

const RegionSizeSchema = Schema.NullOr(
  Schema.Int.check(
    Schema.isBetween(
      { minimum: 1, maximum: MAX_REGION_SIZE },
      { message: `Expected null or an integer from 1 to ${MAX_REGION_SIZE}` },
    ),
  ),
);

const AreaSizeSchema = Schema.Int.check(
  Schema.isBetween(
    { minimum: 1, maximum: MAX_REGION_SIZE },
    { message: `Expected an integer from 1 to ${MAX_REGION_SIZE}` },
  ),
);

/** An area clue `[cell, size]`; the size need not fit the board. */
export const AreaClueSchema = Schema.Tuple([CellIdSchema, AreaSizeSchema]);

const DifferenceSchema = Schema.Int.check(
  Schema.isBetween(
    { minimum: 0, maximum: MAX_DIFFERENCE },
    { message: `Expected an integer from 0 to ${MAX_DIFFERENCE}` },
  ),
);

/** A size difference clue `[a, b, difference]` on a shared side; it need not fit the board. */
export const DifferenceClueSchema = Schema.Tuple([CellIdSchema, CellIdSchema, DifferenceSchema]);

const CountSchema = Schema.Int.check(
  Schema.isBetween(
    { minimum: 0, maximum: MAX_COUNT },
    { message: `Expected an integer from 0 to ${MAX_COUNT}` },
  ),
);

const LineIndexSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0, { message: "Expected a line index (an integer of at least 0)" }),
);

/** A drawn path's cells; whether they exist, differ and touch depends on the board. */
const PathCellsSchema = Schema.Array(CellIdSchema).check(
  Schema.isMinLength(MIN_PATH_CELLS, {
    message: `Expected a path of at least ${MIN_PATH_CELLS} cells`,
  }),
  Schema.isMaxLength(MAX_PATH_CELLS, {
    message: `Expected a path of at most ${MAX_PATH_CELLS} cells`,
  }),
);

/**
 * Where a count clue looks. Each kind is its own member, so a known kind reports the problems of
 * its own fields, including fields that belong to another kind.
 */
export const CountTargetSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("row"), index: LineIndexSchema }),
  Schema.Struct({ kind: Schema.Literal("column"), index: LineIndexSchema }),
  Schema.Struct({
    kind: Schema.Literal("path"),
    cells: PathCellsSchema,
  }),
]).annotate({ message: 'Expected a target object whose kind is "row", "column" or "path"' });

/** The displays each kind of target allows. */
const displaysFor = {
  row: ["start", "end"],
  column: ["start", "end"],
  path: ["solid", "dashed"],
} as const satisfies Record<CountTarget["kind"], readonly CountClue["display"][]>;

/**
 * A count clue `{ color, count, target, display }`. The count need not fit its target, but the
 * display must suit the kind of target: `"start"` or `"end"` for a line, `"solid"` or `"dashed"`
 * for a path.
 */
export const CountClueSchema = Schema.Struct({
  color: ColorSchema,
  count: CountSchema,
  target: CountTargetSchema,
  display: Schema.Literals(["start", "end", "solid", "dashed"]),
}).check(
  Schema.makeFilter((clue) => {
    const allowed: readonly string[] = displaysFor[clue.target.kind];
    if (allowed.includes(clue.display)) return undefined;
    const noun = clue.target.kind === "path" ? "a path" : `a ${clue.target.kind}`;
    return {
      path: ["display"],
      issue: `Expected "${allowed[0]}" or "${allowed[1]}" for ${noun}, not "${clue.display}"`,
    };
  }),
);

export const CountsSchema = Schema.Array(CountClueSchema).check(
  Schema.isMaxLength(MAX_COUNTS, { message: `Expected at most ${MAX_COUNTS} count clues` }),
);

/**
 * A path condition `{ cells, steps, join, negate, display }`, with one step per consecutive pair of
 * cells. Whether the cells exist and touch depends on the board and is checked with the puzzle.
 */
export const ChainClueSchema = Schema.Struct({
  cells: PathCellsSchema,
  steps: Schema.Array(RelationSchema),
  join: Schema.Literals(["all", "any"]),
  negate: Schema.Boolean,
  display: Schema.Literals(["solid", "dashed"]),
}).check(
  Schema.makeFilter((clue) => {
    const expected = clue.cells.length - 1;
    if (clue.steps.length === expected || expected < MIN_PATH_CELLS - 1) return undefined;
    return {
      path: ["steps"],
      issue: `Expected ${expected} ${expected === 1 ? "step" : "steps"}, one per pair of consecutive cells, but found ${clue.steps.length}`,
    };
  }),
);

export const ChainsSchema = Schema.Array(ChainClueSchema).check(
  Schema.isMaxLength(MAX_CHAINS, { message: `Expected at most ${MAX_CHAINS} path conditions` }),
);

export const RulesSchema = Schema.Struct({
  alternate: Schema.Boolean,
  regionSize: RegionSizeSchema,
});

/** Shape templates are drawn on their own grid of this many cells per side. */
const SHAPE_GRID = 8;

const ShapeCoordinateSchema = Schema.Int.check(
  Schema.isBetween(
    { minimum: 0, maximum: SHAPE_GRID - 1 },
    { message: `Expected an integer from 0 to ${SHAPE_GRID - 1}` },
  ),
);

/** Checks that a template's cells are distinct, present, and connected through shared sides. */
function shapeIssues(shape: {
  readonly cells: ReadonlyArray<readonly [number, number]>;
}): PathIssue[] {
  if (shape.cells.length === 0) {
    return [{ path: ["cells"], issue: "A region shape needs at least one cell" }];
  }
  const issues: PathIssue[] = [];
  const cells = new Set<number>();
  shape.cells.forEach(([x, y], index) => {
    const key = y * SHAPE_GRID + x;
    if (cells.has(key)) {
      issues.push({
        path: ["cells", index],
        issue: `Shape cell [${x}, ${y}] is listed more than once`,
      });
    } else {
      cells.add(key);
    }
  });
  if (issues.length > 0) return issues;

  const [start] = cells;
  const reached = new Set<number>([start!]);
  const pending = [start!];
  while (pending.length > 0) {
    const key = pending.pop()!;
    const x = key % SHAPE_GRID;
    const neighbors = [
      x > 0 ? key - 1 : -1,
      x < SHAPE_GRID - 1 ? key + 1 : -1,
      key - SHAPE_GRID,
      key + SHAPE_GRID,
    ];
    for (const next of neighbors) {
      if (cells.has(next) && !reached.has(next)) {
        reached.add(next);
        pending.push(next);
      }
    }
  }
  if (reached.size < cells.size) {
    return [{ path: ["cells"], issue: "The shape's cells must all connect through shared sides" }];
  }
  return [];
}

export const RegionShapeSchema = Schema.Struct({
  cells: Schema.Array(Schema.Tuple([ShapeCoordinateSchema, ShapeCoordinateSchema])),
  // A refined string rather than a literal, so that the union with `null` reports what is wrong
  // instead of treating the field as a tag that matches no member.
  transformations: Schema.String.pipe(
    Schema.refine((value): value is RegionShape["transformations"] => value === "rotations", {
      message: 'Expected "rotations", the only supported transformation',
    }),
  ),
}).check(Schema.makeFilter((shape) => shapeIssues(shape)));

/**
 * A shape clue `[cell, shape]`: the region containing `cell` must match a template written like a
 * non-null `rules.regionShape`. The template need not fit the board.
 */
export const ShapeClueSchema = Schema.Tuple([CellIdSchema, RegionShapeSchema]);

export const RulesV3Schema = Schema.Struct({
  alternate: Schema.Boolean,
  regionSize: RegionSizeSchema,
  regionShape: Schema.NullOr(RegionShapeSchema),
});

const runLengthSchema = ({ maxRunLength }: BoardLimits) =>
  Schema.Int.check(
    Schema.isBetween(
      { minimum: 1, maximum: maxRunLength },
      { message: `Expected a run length from 1 to ${maxRunLength}` },
    ),
  );

/** A list of at most `maxRunsPerLine` runs, or `null`. */
const lineSchema = <S extends Schema.Top>(run: S, { maxRunsPerLine }: BoardLimits) =>
  Schema.NullOr(
    Schema.Array(run).check(
      Schema.isMaxLength(maxRunsPerLine, {
        message: `Expected at most ${maxRunsPerLine} runs in one line`,
      }),
    ),
  );

const runLineSchema = (limits: BoardLimits) => lineSchema(runLengthSchema(limits), limits);

const runsSchema = (limits: BoardLimits) =>
  Schema.Struct({
    ink: ColorSchema,
    rows: Schema.Array(runLineSchema(limits)),
    columns: Schema.Array(runLineSchema(limits)),
  });

const rulesWithRunsSchema = (limits: BoardLimits) =>
  Schema.Struct({
    alternate: Schema.Boolean,
    regionSize: RegionSizeSchema,
    regionShape: Schema.NullOr(RegionShapeSchema),
    runs: Schema.NullOr(runsSchema(limits)),
  });

/**
 * One row or column clue of versions 4 to 10: `null` for no clue, `[]` for no ink, or up to eight
 * run lengths from 1 to 8. The limits do not depend on the board, so a clue too long for its line
 * stays representable.
 */
export const RunLineSchema = runLineSchema(LEGACY_LIMITS);
/** One row or column clue of version 14: as {@link RunLineSchema}, with up to 25 runs from 1 to 25. */
export const RunLineV14Schema = runLineSchema(LARGE_LIMITS);

/** The run clues of versions 4 to 10. */
export const RunsSchema = runsSchema(LEGACY_LIMITS);
/** The run clues of version 14. */
export const RunsV14Schema = runsSchema(LARGE_LIMITS);

/** The rules of versions 4 to 10. */
export const RulesV4Schema = rulesWithRunsSchema(LEGACY_LIMITS);
/** The rules of version 14: those of version 4 with the version 14 run limits. */
export const RulesV14Schema = rulesWithRunsSchema(LARGE_LIMITS);

/** `#` and exactly six hexadecimal digits in either case, kept as written. */
const HexColorSchema = Schema.String.check(
  Schema.makeFilter<string>((color) =>
    /^#[0-9A-Fa-f]{6}$/.test(color)
      ? undefined
      : `Expected a color written as # and six hexadecimal digits, not ${JSON.stringify(color)}`,
  ),
);

const InkIdSchema = Schema.Int.check(
  Schema.isBetween(
    { minimum: 1, maximum: MAX_INKS },
    { message: `Expected an ink ID (an integer from 1 to ${MAX_INKS})` },
  ),
);

const TileIdSchema = Schema.String.check(
  Schema.makeFilter<string>((id) =>
    /^[A-Z]$/.test(id)
      ? undefined
      : `Expected a tile ID (one uppercase letter from A to Z), not ${JSON.stringify(id)}`,
  ),
);

/** A tile ID or `"."` for background. */
const TileValueSchema = Schema.String.check(
  Schema.makeFilter<string>((value) =>
    /^[A-Z.]$/.test(value)
      ? undefined
      : `Expected a tile ID (one uppercase letter from A to Z) or "." for background, not ${JSON.stringify(value)}`,
  ),
);

/** A palette ink `{ id, color }`. */
export const TileInkSchema = Schema.Struct({ id: InkIdSchema, color: HexColorSchema });

/**
 * A tile: `{ id, kind: "solid", ink }` or `{ id, kind: "rising" | "falling", top, bottom }`. Whether
 * the inks exist and differ is checked with the palette.
 */
export const TileSchema = Schema.Union([
  Schema.Struct({ id: TileIdSchema, kind: Schema.Literal("solid"), ink: InkIdSchema }),
  Schema.Struct({ id: TileIdSchema, kind: Schema.Literal("rising"), top: InkIdSchema, bottom: InkIdSchema }),
  Schema.Struct({ id: TileIdSchema, kind: Schema.Literal("falling"), top: InkIdSchema, bottom: InkIdSchema }),
]).annotate({ message: 'Expected a tile object whose kind is "solid", "rising" or "falling"' });

/** A cell's tile value `[cell, value]`, where the value is a tile ID or `"."`. */
export const CellTileSchema = Schema.Tuple([CellIdSchema, TileValueSchema]);

const tileRunSchema = (limits: BoardLimits) => Schema.Tuple([runLengthSchema(limits), TileIdSchema]);

/** One run `[length, tile]` of version 10, 1 to 8 long; background cannot form a run. */
export const TileRunSchema = tileRunSchema(LEGACY_LIMITS);
/** One run `[length, tile]` of version 14, 1 to 25 long. */
export const TileRunV14Schema = tileRunSchema(LARGE_LIMITS);

/**
 * One row or column clue of a version 10 tile puzzle: `null` for no clue, `[]` for no tiles, or up
 * to eight runs. The limits do not depend on the board, so a clue too long for its line stays
 * representable.
 */
export const TileLineSchema = lineSchema(TileRunSchema, LEGACY_LIMITS);
/** One row or column clue of a version 14 tile puzzle, with up to 25 runs. */
export const TileLineV14Schema = lineSchema(TileRunV14Schema, LARGE_LIMITS);

/** Checks the references inside a tile layer that do not depend on the board. */
function tilePaletteIssues(layer: {
  readonly inks: ReadonlyArray<{ readonly id: number }>;
  readonly tiles: ReadonlyArray<
    | { readonly id: string; readonly kind: "solid"; readonly ink: number }
    | { readonly id: string; readonly kind: "rising" | "falling"; readonly top: number; readonly bottom: number }
  >;
  readonly fixed: ReadonlyArray<readonly [number, string]>;
  readonly rows: ReadonlyArray<ReadonlyArray<readonly [number, string]> | null>;
  readonly columns: ReadonlyArray<ReadonlyArray<readonly [number, string]> | null>;
}): PathIssue[] {
  const issues: PathIssue[] = [];
  const inks = new Set<number>();
  layer.inks.forEach(({ id }, index) => {
    if (inks.has(id)) {
      issues.push({ path: ["inks", index, "id"], issue: `Ink ${id} is listed more than once` });
    } else {
      inks.add(id);
    }
  });
  const tiles = new Set<string>();
  const checkInk = (at: PropertyKey[], ink: number): void => {
    if (!inks.has(ink)) issues.push({ path: at, issue: `Ink ${ink} is not in the palette` });
  };
  layer.tiles.forEach((tile, index) => {
    if (tiles.has(tile.id)) {
      issues.push({ path: ["tiles", index, "id"], issue: `Tile ${tile.id} is listed more than once` });
    } else {
      tiles.add(tile.id);
    }
    if (tile.kind === "solid") {
      checkInk(["tiles", index, "ink"], tile.ink);
      return;
    }
    checkInk(["tiles", index, "top"], tile.top);
    checkInk(["tiles", index, "bottom"], tile.bottom);
    if (tile.top === tile.bottom) {
      issues.push({
        path: ["tiles", index, "bottom"],
        issue: `A split tile needs two different inks, but its top and bottom are both ink ${tile.top}`,
      });
    }
  });
  const checkTile = (at: PropertyKey[], id: string): void => {
    if (id !== TILE_BACKGROUND && !tiles.has(id)) {
      issues.push({ path: at, issue: `Tile ${id} is not one of the puzzle's tiles` });
    }
  };
  layer.fixed.forEach(([, value], index) => checkTile(["fixed", index, 1], value));
  for (const field of ["rows", "columns"] as const) {
    layer[field].forEach((line, index) =>
      line?.forEach(([, tile], run) => checkTile([field, index, run, 1], tile)),
    );
  }
  return issues;
}

const tileRunsSchema = <S extends Schema.Top>(line: S) =>
  Schema.Struct({
    background: HexColorSchema,
    inks: Schema.Array(TileInkSchema).check(
      Schema.isMinLength(1, { message: "Expected at least one ink" }),
      Schema.isMaxLength(MAX_INKS, { message: `Expected at most ${MAX_INKS} inks` }),
    ),
    tiles: Schema.Array(TileSchema).check(
      Schema.isMinLength(1, { message: "Expected at least one tile" }),
      Schema.isMaxLength(MAX_TILES, { message: `Expected at most ${MAX_TILES} tiles` }),
    ),
    fixed: Schema.Array(CellTileSchema),
    rows: Schema.Array(line),
    columns: Schema.Array(line),
  });

/**
 * The version 10 tile layer `{ background, inks, tiles, fixed, rows, columns }`. Its own references
 * are checked here; fixed cells and the number of line clues depend on the board and are checked
 * with the puzzle.
 */
export const TileRunsSchema = tileRunsSchema(TileLineSchema).check(
  Schema.makeFilter((layer) => tilePaletteIssues(layer)),
);
/** The version 14 tile layer: as {@link TileRunsSchema}, with the version 14 run limits. */
export const TileRunsV14Schema = tileRunsSchema(TileLineV14Schema).check(
  Schema.makeFilter((layer) => tilePaletteIssues(layer)),
);

type PathIssue = { path: ReadonlyArray<PropertyKey>; issue: string };

type ShapedPair = readonly [number, number, unknown];

interface ShapedPuzzle {
  readonly width: number;
  readonly height: number;
  readonly holes: ReadonlyArray<number>;
  readonly colors: ReadonlyArray<readonly [number, string]>;
  readonly edges: ReadonlyArray<ShapedPair>;
  readonly relations?: ReadonlyArray<ShapedPair>;
  readonly areas?: ReadonlyArray<readonly [number, number]>;
  readonly differences?: ReadonlyArray<ShapedPair>;
  readonly shapes?: ReadonlyArray<readonly [number, unknown]>;
  readonly counts?: ReadonlyArray<{ readonly target: ShapedTarget }>;
  readonly chains?: ReadonlyArray<{ readonly cells: ReadonlyArray<number> }>;
}

type ShapedTarget =
  | { readonly kind: "row" | "column"; readonly index: number }
  | { readonly kind: "path"; readonly cells: ReadonlyArray<number> };

/** Checks the references that depend on the board size. */
function referenceIssues(puzzle: ShapedPuzzle): PathIssue[] {
  const issues: PathIssue[] = [];
  const { width, height } = puzzle;
  const cellCount = width * height;
  const range = `0 to ${cellCount - 1}`;
  const holes = new Set<number>();

  puzzle.holes.forEach((cell, index) => {
    if (cell >= cellCount) {
      issues.push({ path: ["holes", index], issue: `Cell ${cell} is outside the board (${range})` });
    } else if (holes.has(cell)) {
      issues.push({ path: ["holes", index], issue: `Cell ${cell} is listed as a hole twice` });
    } else {
      holes.add(cell);
    }
  });
  if (holes.size === cellCount) {
    issues.push({ path: ["holes"], issue: "Every cell is a hole; at least one cell must remain" });
  }

  const describeCell = (cell: number): string | undefined =>
    cell >= cellCount
      ? `Cell ${cell} is outside the board (${range})`
      : holes.has(cell)
        ? `Cell ${cell} is a hole`
        : undefined;

  /** A path names distinct active cells, each sharing a side with the one before it. */
  const checkPath = (at: PropertyKey[], cells: ReadonlyArray<number>): void => {
    const visited = new Set<number>();
    cells.forEach((cell, step) => {
      const problem = describeCell(cell);
      const previous = cells[step - 1];
      if (problem !== undefined) {
        issues.push({ path: [...at, "cells", step], issue: problem });
      } else if (visited.has(cell)) {
        issues.push({ path: [...at, "cells", step], issue: `The path visits cell ${cell} twice` });
      } else if (
        previous !== undefined &&
        describeCell(previous) === undefined &&
        !areNeighbors(width, Math.min(previous, cell), Math.max(previous, cell))
      ) {
        issues.push({
          path: [...at, "cells", step],
          issue: `Cells ${previous} and ${cell} are consecutive in the path but do not share a side`,
        });
      }
      visited.add(cell);
    });
  };

  const colored = new Set<number>();
  puzzle.colors.forEach(([cell], index) => {
    const problem = describeCell(cell);
    if (problem !== undefined) {
      issues.push({ path: ["colors", index, 0], issue: problem });
    } else if (colored.has(cell)) {
      issues.push({ path: ["colors", index, 0], issue: `Cell ${cell} has more than one color clue` });
    } else {
      colored.add(cell);
    }
  });

  /** Checks clues that name a shared side; each side may carry one clue of each kind. */
  const checkSides = (field: string, noun: string, clues: ReadonlyArray<ShapedPair>): void => {
    const sides = new Set<number>();
    clues.forEach(([a, b], index) => {
      const problem = describeCell(a) ?? describeCell(b);
      if (problem !== undefined) {
        issues.push({ path: [field, index], issue: problem });
      } else if (a >= b) {
        issues.push({
          path: [field, index],
          issue: `${noun} ${a}-${b} must list the lower cell ID first, as ${Math.min(a, b)}-${Math.max(a, b)}`,
        });
      } else if (!areNeighbors(width, a, b)) {
        issues.push({ path: [field, index], issue: `Cells ${a} and ${b} do not share a side` });
      } else if (sides.has(a * cellCount + b)) {
        issues.push({ path: [field, index], issue: `${noun} ${a}-${b} has more than one clue` });
      } else {
        sides.add(a * cellCount + b);
      }
    });
  };
  checkSides("edges", "Edge", puzzle.edges);
  if (puzzle.relations !== undefined) checkSides("relations", "Relation", puzzle.relations);
  if (puzzle.differences !== undefined) {
    checkSides("differences", "Difference", puzzle.differences);
  }

  const marked = new Set<number>();
  puzzle.areas?.forEach(([cell], index) => {
    const problem = describeCell(cell);
    if (problem !== undefined) {
      issues.push({ path: ["areas", index, 0], issue: problem });
    } else if (marked.has(cell)) {
      issues.push({ path: ["areas", index, 0], issue: `Cell ${cell} has more than one area clue` });
    } else {
      marked.add(cell);
    }
  });

  const shaped = new Set<number>();
  puzzle.shapes?.forEach(([cell], index) => {
    const problem = describeCell(cell);
    if (problem !== undefined) {
      issues.push({ path: ["shapes", index, 0], issue: problem });
    } else if (shaped.has(cell)) {
      issues.push({ path: ["shapes", index, 0], issue: `Cell ${cell} has more than one shape clue` });
    } else {
      shaped.add(cell);
    }
  });

  puzzle.counts?.forEach(({ target }, index) => {
    const at = ["counts", index, "target"];
    if (target.kind !== "path") {
      const lines = target.kind === "row" ? height : width;
      if (target.index >= lines) {
        const noun = target.kind === "row" ? "Row" : "Column";
        issues.push({
          path: [...at, "index"],
          issue: `${noun} ${target.index} is outside the board (${target.kind}s 0 to ${lines - 1})`,
        });
      }
      return;
    }
    checkPath(at, target.cells);
  });

  puzzle.chains?.forEach(({ cells }, index) => checkPath(["chains", index], cells));

  return issues;
}

interface ShapedPuzzleV2 extends ShapedPuzzle {
  readonly answerMode: AnswerMode;
  readonly relations: ReadonlyArray<ShapedPair>;
  readonly rules: {
    readonly alternate: boolean;
    readonly regionSize: number | null;
    readonly regionShape?: unknown;
    readonly runs?: unknown;
  };
}

/** Checks that clues and rules only concern the answer variables the answer mode enables. */
function modeIssues(puzzle: ShapedPuzzleV2): PathIssue[] {
  const issues: PathIssue[] = [];
  if (puzzle.answerMode === "colors") {
    if (puzzle.edges.length > 0) {
      issues.push({
        path: ["edges"],
        issue: "A colors-only puzzle has no edge answers, so it cannot have edge clues",
      });
    }
    if (puzzle.rules.regionSize !== null) {
      issues.push({
        path: ["rules", "regionSize"],
        issue: "A colors-only puzzle has no regions, so its region size must be null",
      });
    }
    if ((puzzle.rules.regionShape ?? null) !== null) {
      issues.push({
        path: ["rules", "regionShape"],
        issue: "A colors-only puzzle has no regions, so its region shape must be null",
      });
    }
    if ((puzzle.areas?.length ?? 0) > 0) {
      issues.push({
        path: ["areas"],
        issue: "A colors-only puzzle has no regions, so it cannot have area clues",
      });
    }
    if ((puzzle.differences?.length ?? 0) > 0) {
      issues.push({
        path: ["differences"],
        issue: "A colors-only puzzle has no regions, so it cannot have size difference clues",
      });
    }
    if ((puzzle.shapes?.length ?? 0) > 0) {
      issues.push({
        path: ["shapes"],
        issue: "A colors-only puzzle has no regions, so it cannot have shape clues",
      });
    }
  } else if (puzzle.answerMode === "borders") {
    if (puzzle.colors.length > 0) {
      issues.push({
        path: ["colors"],
        issue: "A borders-only puzzle has no color answers, so it cannot have color clues",
      });
    }
    if (puzzle.relations.length > 0) {
      issues.push({
        path: ["relations"],
        issue: "A borders-only puzzle has no color answers, so it cannot have relation clues",
      });
    }
    if (puzzle.rules.alternate) {
      issues.push({
        path: ["rules", "alternate"],
        issue: "A borders-only puzzle has no color answers, so alternate must be false",
      });
    }
    if ((puzzle.rules.runs ?? null) !== null) {
      issues.push({
        path: ["rules", "runs"],
        issue: "A borders-only puzzle has no color answers, so its runs must be null",
      });
    }
    if ((puzzle.counts?.length ?? 0) > 0) {
      issues.push({
        path: ["counts"],
        issue: "A borders-only puzzle has no color answers, so it cannot have count clues",
      });
    }
    if ((puzzle.chains?.length ?? 0) > 0) {
      issues.push({
        path: ["chains"],
        issue: "A borders-only puzzle has no color answers, so it cannot have path conditions",
      });
    }
  }
  return issues;
}

/** Checks that the run clues have one entry per row and per column of the board. */
function runsIssues(puzzle: {
  readonly width: number;
  readonly height: number;
  readonly rules: {
    readonly runs: {
      readonly rows: ReadonlyArray<unknown>;
      readonly columns: ReadonlyArray<unknown>;
    } | null;
  };
}): PathIssue[] {
  const { runs } = puzzle.rules;
  if (runs === null) return [];
  const issues: PathIssue[] = [];
  const count = (field: "rows" | "columns", noun: string, expected: number): void => {
    const found = runs[field].length;
    if (found !== expected) {
      issues.push({
        path: ["rules", "runs", field],
        issue: `Expected ${expected} ${noun} ${expected === 1 ? "clue" : "clues"}, one per ${noun}, but found ${found}`,
      });
    }
  };
  count("rows", "row", puzzle.height);
  count("columns", "column", puzzle.width);
  return issues;
}

const commonPuzzleFields = {
  title: TitleSchema,
  authorHints: AuthorHintsSchema,
  width: dimensionSchema(LEGACY_LIMITS),
  height: dimensionSchema(LEGACY_LIMITS),
  holes: Schema.Array(CellIdSchema),
  colors: Schema.Array(CellColorSchema),
  edges: Schema.Array(EdgeValueSchema),
  rules: RulesSchema,
};

export const PuzzleV1Schema = Schema.Struct({
  version: Schema.Literal(1),
  ...commonPuzzleFields,
}).check(Schema.makeFilter((puzzle) => referenceIssues(puzzle)));

export const PuzzleV2Schema = Schema.Struct({
  version: Schema.Literal(2),
  ...commonPuzzleFields,
  answerMode: AnswerModeSchema,
  relations: Schema.Array(RelationClueSchema),
}).check(Schema.makeFilter((puzzle) => [...referenceIssues(puzzle), ...modeIssues(puzzle)]));

export const PuzzleV3Schema = Schema.Struct({
  version: Schema.Literal(3),
  ...commonPuzzleFields,
  answerMode: AnswerModeSchema,
  relations: Schema.Array(RelationClueSchema),
  rules: RulesV3Schema,
}).check(Schema.makeFilter((puzzle) => [...referenceIssues(puzzle), ...modeIssues(puzzle)]));

export const PuzzleV4Schema = Schema.Struct({
  version: Schema.Literal(4),
  ...commonPuzzleFields,
  answerMode: AnswerModeSchema,
  relations: Schema.Array(RelationClueSchema),
  rules: RulesV4Schema,
}).check(
  Schema.makeFilter((puzzle) => [
    ...referenceIssues(puzzle),
    ...modeIssues(puzzle),
    ...runsIssues(puzzle),
  ]),
);

export const PuzzleV5Schema = Schema.Struct({
  version: Schema.Literal(5),
  ...commonPuzzleFields,
  answerMode: AnswerModeSchema,
  relations: Schema.Array(RelationClueSchema),
  areas: Schema.Array(AreaClueSchema),
  rules: RulesV4Schema,
}).check(
  Schema.makeFilter((puzzle) => [
    ...referenceIssues(puzzle),
    ...modeIssues(puzzle),
    ...runsIssues(puzzle),
  ]),
);

export const PuzzleV6Schema = Schema.Struct({
  version: Schema.Literal(6),
  ...commonPuzzleFields,
  answerMode: AnswerModeSchema,
  relations: Schema.Array(RelationClueSchema),
  areas: Schema.Array(AreaClueSchema),
  differences: Schema.Array(DifferenceClueSchema),
  rules: RulesV4Schema,
}).check(
  Schema.makeFilter((puzzle) => [
    ...referenceIssues(puzzle),
    ...modeIssues(puzzle),
    ...runsIssues(puzzle),
  ]),
);

/** The fields of version 7, which later versions extend. */
const puzzleV7Fields = {
  ...commonPuzzleFields,
  answerMode: AnswerModeSchema,
  relations: Schema.Array(RelationClueSchema),
  areas: Schema.Array(AreaClueSchema),
  differences: Schema.Array(DifferenceClueSchema),
  shapes: Schema.Array(ShapeClueSchema),
  rules: RulesV4Schema,
};

/** Every check that depends on more than one field, from version 4 on. */
const puzzleIssues = Schema.makeFilter(
  (puzzle: ShapedPuzzleV2 & Parameters<typeof runsIssues>[0]) => [
    ...referenceIssues(puzzle),
    ...modeIssues(puzzle),
    ...runsIssues(puzzle),
  ],
);

export const PuzzleV7Schema = Schema.Struct({
  version: Schema.Literal(7),
  ...puzzleV7Fields,
}).check(puzzleIssues);

export const PuzzleV8Schema = Schema.Struct({
  version: Schema.Literal(8),
  ...puzzleV7Fields,
  counts: CountsSchema,
}).check(puzzleIssues);

export const PuzzleV9Schema = Schema.Struct({
  version: Schema.Literal(9),
  ...puzzleV7Fields,
  counts: CountsSchema,
  chains: ChainsSchema,
}).check(puzzleIssues);

interface ShapedTilePuzzle extends ShapedPuzzleV2 {
  readonly counts: NonNullable<ShapedPuzzle["counts"]>;
  readonly chains: NonNullable<ShapedPuzzle["chains"]>;
  readonly tileRuns: {
    readonly fixed: ReadonlyArray<readonly [number, string]>;
    readonly rows: ReadonlyArray<unknown>;
    readonly columns: ReadonlyArray<unknown>;
  } | null;
}

/**
 * Checks a tile layer against the board and the rest of the puzzle: fixed values on distinct active
 * cells, one clue per row and column, a mode with color answers, and an inactive two-color layer.
 */
function tileIssues(puzzle: ShapedTilePuzzle): PathIssue[] {
  const layer = puzzle.tileRuns;
  if (layer === null) return [];
  const issues: PathIssue[] = [];
  if (puzzle.answerMode === "borders") {
    issues.push({
      path: ["tileRuns"],
      issue: "A borders-only puzzle has no color answers, so its tile runs must be null",
    });
  }
  const inactive = "A puzzle with tile runs replaces the two-color rules, so";
  const lists = [
    ["colors", puzzle.colors, "it cannot have color clues"],
    ["relations", puzzle.relations, "it cannot have relation clues"],
    ["counts", puzzle.counts, "it cannot have count clues"],
    ["chains", puzzle.chains, "it cannot have path conditions"],
  ] as const;
  for (const [field, list, rest] of lists) {
    if (list.length > 0) issues.push({ path: [field], issue: `${inactive} ${rest}` });
  }
  if (puzzle.rules.alternate) {
    issues.push({ path: ["rules", "alternate"], issue: `${inactive} alternate must be false` });
  }
  if ((puzzle.rules.runs ?? null) !== null) {
    issues.push({ path: ["rules", "runs"], issue: `${inactive} its two-color runs must be null` });
  }

  const cellCount = puzzle.width * puzzle.height;
  const holes = new Set(puzzle.holes);
  const fixed = new Set<number>();
  layer.fixed.forEach(([cell], index) => {
    const at = ["tileRuns", "fixed", index, 0];
    if (cell >= cellCount) {
      issues.push({ path: at, issue: `Cell ${cell} is outside the board (0 to ${cellCount - 1})` });
    } else if (holes.has(cell)) {
      issues.push({ path: at, issue: `Cell ${cell} is a hole` });
    } else if (fixed.has(cell)) {
      issues.push({ path: at, issue: `Cell ${cell} has more than one fixed value` });
    } else {
      fixed.add(cell);
    }
  });
  const count = (field: "rows" | "columns", noun: string, expected: number): void => {
    const found = layer[field].length;
    if (found !== expected) {
      issues.push({
        path: ["tileRuns", field],
        issue: `Expected ${expected} ${noun} ${expected === 1 ? "clue" : "clues"}, one per ${noun}, but found ${found}`,
      });
    }
  };
  count("rows", "row", puzzle.height);
  count("columns", "column", puzzle.width);
  return issues;
}

/**
 * Version 10 adds `tileRuns` after `chains`. `null` keeps the version 9 meaning of every field; a
 * tile layer replaces the two-color rules.
 */
export const PuzzleV10Schema = Schema.Struct({
  version: Schema.Literal(10),
  ...puzzleV7Fields,
  counts: CountsSchema,
  chains: ChainsSchema,
  tileRuns: Schema.NullOr(TileRunsSchema),
}).check(puzzleIssues, Schema.makeFilter((puzzle) => tileIssues(puzzle)));

/**
 * Version 14 has exactly the version 10 fields and meaning on boards of 1 to 25 cells per side, with
 * run clues of up to 25 runs, each 1 to 25 long. Every other limit is version 10's.
 */
export const PuzzleV14Schema = Schema.Struct({
  version: Schema.Literal(14),
  ...puzzleV7Fields,
  width: dimensionSchema(LARGE_LIMITS),
  height: dimensionSchema(LARGE_LIMITS),
  counts: CountsSchema,
  chains: ChainsSchema,
  tileRuns: Schema.NullOr(TileRunsV14Schema),
  rules: RulesV14Schema,
}).check(puzzleIssues, Schema.makeFilter((puzzle) => tileIssues(puzzle)));

export const PuzzleSchema = Schema.Union([
  PuzzleV1Schema,
  PuzzleV2Schema,
  PuzzleV3Schema,
  PuzzleV4Schema,
  PuzzleV5Schema,
  PuzzleV6Schema,
  PuzzleV7Schema,
  PuzzleV8Schema,
  PuzzleV9Schema,
  PuzzleV10Schema,
  PuzzleV14Schema,
]);

const DigitSchema = Schema.Int.check(
  Schema.isBetween(
    { minimum: 1, maximum: MAX_DIGIT },
    { message: `Expected a digit (an integer from 1 to ${MAX_DIGIT})` },
  ),
);

/** A cell's digit `[cell, digit]`; whether both fit the board is checked with the puzzle. */
export const CellDigitSchema = Schema.Tuple([CellIdSchema, DigitSchema]);

const DigitSizeSchema = Schema.Int.check(
  Schema.makeFilter<number>((size) =>
    (DIGIT_SIZES as readonly number[]).includes(size)
      ? undefined
      : `Expected ${DIGIT_SIZES.join(" or ")}, not ${size}`,
  ),
);

const BoxSideSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(1, { message: "Expected a box side (an integer of at least 1)" }),
);

export const DigitBoxesSchema = Schema.Struct({ width: BoxSideSchema, height: BoxSideSchema });

/**
 * A custom group: cell IDs whose digits must all differ. Its size, distinct cells and whether they
 * fit the board are checked with the puzzle.
 */
export const DigitGroupSchema = Schema.Array(CellIdSchema);

/** Up to `MAX_DIGIT_GROUPS` custom groups, in file order. */
export const DigitGroupsSchema = Schema.Array(DigitGroupSchema).check(
  Schema.isMaxLength(MAX_DIGIT_GROUPS, {
    message: `Expected at most ${MAX_DIGIT_GROUPS} groups`,
  }),
);

/** The version 11 rules: optional standard boxes only. */
export const DigitRulesV11Schema = Schema.Struct({ boxes: Schema.NullOr(DigitBoxesSchema) });

/** The version 12 rules: the version 11 boxes and a required list of custom groups. */
export const DigitRulesV12Schema = Schema.Struct({
  boxes: Schema.NullOr(DigitBoxesSchema),
  groups: DigitGroupsSchema,
});

/**
 * One row or column clue for shaded cells: `null` for no clue, `[]` for no shaded cell, or run
 * lengths in reading order. How many runs and how long each may be depends on the board's side and
 * is checked with the puzzle; a clue that fits the board but not its line stays valid.
 */
export const DigitShadingLineSchema = Schema.NullOr(
  Schema.Array(
    Schema.Int.check(
      Schema.isBetween(
        { minimum: 1, maximum: MAX_DIGIT },
        { message: `Expected a run length (an integer from 1 to ${MAX_DIGIT})` },
      ),
    ),
  ).check(
    Schema.isMaxLength(MAX_DIGIT, { message: `Expected at most ${MAX_DIGIT} runs in one line` }),
  ),
);

/**
 * Shading run clues beside a digit board: a clue per row and per column, and the digits that are
 * shaded, or `null` when shading is an independent answer. Counts, lengths, and digits that depend
 * on the board are checked with the puzzle.
 */
export const DigitShadingSchema = Schema.Struct({
  rows: Schema.Array(DigitShadingLineSchema),
  columns: Schema.Array(DigitShadingLineSchema),
  digits: Schema.NullOr(Schema.Array(DigitSchema)),
});

/** The version 13 rules: the version 12 boxes and groups, and required shading clues or `null`. */
export const DigitRulesV13Schema = Schema.Struct({
  boxes: Schema.NullOr(DigitBoxesSchema),
  groups: DigitGroupsSchema,
  shading: Schema.NullOr(DigitShadingSchema),
});

/** The rules of any digit puzzle version. */
export const DigitRulesSchema = Schema.Union([
  DigitRulesV11Schema,
  DigitRulesV12Schema,
  DigitRulesV13Schema,
]);

type ShapedShading = {
  readonly rows: ReadonlyArray<ReadonlyArray<number> | null>;
  readonly columns: ReadonlyArray<ReadonlyArray<number> | null>;
  readonly digits: ReadonlyArray<number> | null;
};

/** A digit puzzle as decoded, before its fields are copied into a `DigitPuzzle`. */
interface ShapedDigitPuzzle {
  readonly width: number;
  readonly height: number;
  readonly givens: ReadonlyArray<readonly [number, number]>;
  readonly rules: {
    readonly boxes: { readonly width: number; readonly height: number } | null;
    readonly groups?: ReadonlyArray<ReadonlyArray<number>>;
    readonly shading?: ShapedShading | null;
  };
}

/** "A" for the first column, as the board labels it. */
const columnLabel = (index: number): string => String.fromCharCode(65 + index);

/**
 * Checks shading clues against a board of side N: one clue per row and per column, at most N runs
 * in each, every run from 1 to N long, and 1 to N distinct shaded digits from 1 to N. A clue too
 * long for its line is allowed. A board that is not square already has an issue and only has its
 * clue counts checked.
 */
function shadingIssues(puzzle: ShapedDigitPuzzle): PathIssue[] {
  const shading = puzzle.rules.shading;
  if (shading === undefined || shading === null) return [];
  const issues: PathIssue[] = [];
  const { width, height } = puzzle;
  const square = width === height;
  const lines = (field: "rows" | "columns", noun: string, expected: number): void => {
    const found = shading[field].length;
    if (found !== expected) {
      issues.push({
        path: ["rules", "shading", field],
        issue: `Expected ${expected} ${noun} clues, one per ${noun}, but found ${found}`,
      });
    }
    if (!square) return;
    shading[field].forEach((line, index) => {
      if (line === null) return;
      const label = field === "rows" ? `row ${index + 1}` : `column ${columnLabel(index)}`;
      const name = label[0]!.toUpperCase() + label.slice(1);
      if (line.length > width) {
        issues.push({
          path: ["rules", "shading", field, index],
          issue: `${name} lists ${line.length} runs; a line of a ${width} by ${width} board lists at most ${width}`,
        });
      }
      line.forEach((run, position) => {
        if (run > width) {
          issues.push({
            path: ["rules", "shading", field, index, position],
            issue: `Run length ${run} in ${label} does not fit a ${width} by ${width} board (1 to ${width})`,
          });
        }
      });
    });
  };
  lines("rows", "row", height);
  lines("columns", "column", width);
  const { digits } = shading;
  if (digits !== null) {
    if (digits.length === 0) {
      issues.push({
        path: ["rules", "shading", "digits"],
        issue: "Expected at least one shaded digit, or null for shading chosen independently of digits",
      });
    }
    const seen = new Set<number>();
    digits.forEach((digit, index) => {
      if (square && digit > width) {
        issues.push({
          path: ["rules", "shading", "digits", index],
          issue: `Digit ${digit} does not fit a ${width} by ${width} board (1 to ${width})`,
        });
      } else if (seen.has(digit)) {
        issues.push({
          path: ["rules", "shading", "digits", index],
          issue: `Digit ${digit} is listed more than once among the shaded digits`,
        });
      }
      seen.add(digit);
    });
  }
  return issues;
}

/**
 * Checks each custom group: 2 to N cells for a square board of side N, each on the board and
 * listed once. Groups are numbered from 1 in messages, as in the puzzle's key.
 */
function groupIssues(puzzle: ShapedDigitPuzzle): PathIssue[] {
  const issues: PathIssue[] = [];
  const { width, height } = puzzle;
  const cellCount = width * height;
  (puzzle.rules.groups ?? []).forEach((group, index) => {
    const number = index + 1;
    // A board that is not square already has an issue, so only the minimum applies to it.
    const tooLong = width === height && group.length > width;
    if (group.length < MIN_DIGIT_GROUP_CELLS || tooLong) {
      issues.push({
        path: ["rules", "groups", index],
        issue: `Group ${number} lists ${group.length} ${group.length === 1 ? "cell" : "cells"}; a group on a ${width} by ${width} board lists ${MIN_DIGIT_GROUP_CELLS} to ${width} cells`,
      });
    }
    const seen = new Set<number>();
    group.forEach((cell, position) => {
      if (cell >= cellCount) {
        issues.push({
          path: ["rules", "groups", index, position],
          issue: `Cell ${cell} in group ${number} is outside the board (0 to ${cellCount - 1})`,
        });
      } else if (seen.has(cell)) {
        issues.push({
          path: ["rules", "groups", index, position],
          issue: `Cell ${cell} is listed more than once in group ${number}`,
        });
      } else {
        seen.add(cell);
      }
    });
  });
  return issues;
}

/** Checks a square board, its boxes and groups, and givens on distinct cells with fitting digits. */
function digitIssues(puzzle: ShapedDigitPuzzle): PathIssue[] {
  const issues: PathIssue[] = [];
  const { width, height, givens } = puzzle;
  const square = width === height;
  if (!square) {
    issues.push({
      path: ["height"],
      issue: `A digit puzzle is square, so its height must equal its width (${width}), not ${height}`,
    });
  }
  const { boxes } = puzzle.rules;
  const box = DIGIT_BOXES[width as DigitPuzzle["width"]];
  if (boxes !== null && square && (boxes.width !== box.width || boxes.height !== box.height)) {
    issues.push({
      path: ["rules", "boxes"],
      issue: `A ${width} by ${width} board needs ${box.width} by ${box.height} boxes or null, not ${boxes.width} by ${boxes.height}`,
    });
  }
  const cellCount = width * height;
  const given = new Set<number>();
  givens.forEach(([cell, digit], index) => {
    if (cell >= cellCount) {
      issues.push({
        path: ["givens", index, 0],
        issue: `Cell ${cell} is outside the board (0 to ${cellCount - 1})`,
      });
    } else if (given.has(cell)) {
      issues.push({ path: ["givens", index, 0], issue: `Cell ${cell} has more than one given` });
    } else {
      given.add(cell);
    }
    if (square && digit > width) {
      issues.push({
        path: ["givens", index, 1],
        issue: `Digit ${digit} does not fit a ${width} by ${width} board (1 to ${width})`,
      });
    }
  });
  return [...issues, ...groupIssues(puzzle), ...shadingIssues(puzzle)];
}

/**
 * Version 11, the digit puzzle `{ version, title, width, height, givens, rules: { boxes } }`. Its
 * fields are independent of versions 1 to 10.
 */
export const DigitPuzzleV11Schema = Schema.Struct({
  version: Schema.Literal(11),
  title: TitleSchema,
  authorHints: AuthorHintsSchema,
  width: DigitSizeSchema,
  height: DigitSizeSchema,
  givens: Schema.Array(CellDigitSchema),
  rules: DigitRulesV11Schema,
}).check(Schema.makeFilter((puzzle) => digitIssues(puzzle)));

/** Version 12, version 11 with a required `rules.groups` list of custom groups. */
export const DigitPuzzleV12Schema = Schema.Struct({
  version: Schema.Literal(12),
  title: TitleSchema,
  authorHints: AuthorHintsSchema,
  width: DigitSizeSchema,
  height: DigitSizeSchema,
  givens: Schema.Array(CellDigitSchema),
  rules: DigitRulesV12Schema,
}).check(Schema.makeFilter((puzzle) => digitIssues(puzzle)));

/** Version 13, version 12 with a required `rules.shading`, shading run clues or `null`. */
export const DigitPuzzleV13Schema = Schema.Struct({
  version: Schema.Literal(13),
  title: TitleSchema,
  authorHints: AuthorHintsSchema,
  width: DigitSizeSchema,
  height: DigitSizeSchema,
  givens: Schema.Array(CellDigitSchema),
  rules: DigitRulesV13Schema,
}).check(Schema.makeFilter((puzzle) => digitIssues(puzzle)));

/** A digit puzzle of any version. */
export const DigitPuzzleSchema = Schema.Union([
  DigitPuzzleV11Schema,
  DigitPuzzleV12Schema,
  DigitPuzzleV13Schema,
]);

/** Any puzzle document: a color and region puzzle of versions 1 to 10 or 14, or a digit puzzle. */
export const PuzzleDocumentSchema = Schema.Union([PuzzleSchema, DigitPuzzleSchema]);

/**
 * Tile answers replace colors but can still have edges. Digit answers use only digits, with
 * empty colors and edges, and list shaded cells when their puzzle's shading is independent of the
 * digits. The engine checks whether the values fit the particular board.
 */
export const AnswerSchema = Schema.Struct({
  colors: Schema.Array(CellColorSchema),
  edges: Schema.Array(EdgeValueSchema),
  tiles: Schema.optionalKey(Schema.Array(CellTileSchema)),
  digits: Schema.optionalKey(Schema.Array(CellDigitSchema)),
  shaded: Schema.optionalKey(Schema.Array(CellIdSchema)),
}).check(Schema.makeFilter((answer) => answerIssues(answer)));

/**
 * Checks that an answer uses one family of cell values: colors, tiles or digits, and that shaded
 * cells come only with digits, in strictly increasing order.
 */
function answerIssues(answer: {
  readonly colors: ReadonlyArray<unknown>;
  readonly edges: ReadonlyArray<unknown>;
  readonly tiles?: ReadonlyArray<unknown>;
  readonly digits?: ReadonlyArray<unknown>;
  readonly shaded?: ReadonlyArray<number>;
}): PathIssue[] {
  const issues: PathIssue[] = [];
  if (answer.shaded !== undefined) {
    if (answer.digits === undefined) {
      issues.push({
        path: ["shaded"],
        issue: "Only an answer with digits can list shaded cells",
      });
    }
    answer.shaded.forEach((cell, index) => {
      const previous = answer.shaded![index - 1];
      if (previous !== undefined && cell <= previous) {
        issues.push({
          path: ["shaded", index],
          issue: `Shaded cells are listed in strictly increasing order, so cell ${cell} cannot follow cell ${previous}`,
        });
      }
    });
  }
  if (answer.digits !== undefined) {
    const others = "An answer with digits belongs to a digit puzzle, so";
    if (answer.colors.length > 0) {
      issues.push({ path: ["colors"], issue: `${others} its colors must be empty` });
    }
    if (answer.edges.length > 0) {
      issues.push({ path: ["edges"], issue: `${others} its edges must be empty` });
    }
    if (answer.tiles !== undefined) {
      issues.push({ path: ["tiles"], issue: `${others} it cannot have tiles` });
    }
  } else if (answer.tiles !== undefined && answer.colors.length > 0) {
    issues.push({
      path: ["colors"],
      issue: "An answer with tiles has no two-color answers, so its colors must be empty",
    });
  }
  return issues;
}

const LimitSchema = Schema.Int.check(
  Schema.isBetween(
    { minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    { message: "Expected a positive integer node budget" },
  ),
);

/** Whether a decoded puzzle is version 13 with shading chosen independently of its digits. */
const hasIndependentShading = (puzzle: {
  readonly version: number;
  readonly rules: object;
}): boolean => {
  if (puzzle.version !== 13 || !("shading" in puzzle.rules)) return false;
  const shading = puzzle.rules.shading as ShapedShading | null;
  return shading !== null && shading.digits === null;
};

/**
 * Checks that a check request's answer uses the cell values of its puzzle's family: digits for a
 * digit puzzle and none for any other, and shaded cells exactly when the puzzle's shading is
 * independent of its digits. Whether the answer fits the puzzle is the engine's check.
 */
function familyIssues(request: {
  readonly puzzle: { readonly version: number; readonly rules: object };
  readonly answer: { readonly digits?: unknown; readonly shaded?: unknown };
}): PathIssue[] {
  const digitPuzzle = isDigitVersion(request.puzzle.version);
  if (digitPuzzle && request.answer.digits === undefined) {
    return [{ path: ["answer", "digits"], issue: "An answer to a digit puzzle must list its digits" }];
  }
  if (!digitPuzzle && request.answer.digits !== undefined) {
    return [
      {
        path: ["answer", "digits"],
        issue: `A version ${request.puzzle.version} puzzle has no digits, so its answer cannot list them`,
      },
    ];
  }
  if (!digitPuzzle) return [];
  const independent = hasIndependentShading(request.puzzle);
  if (independent && request.answer.shaded === undefined) {
    return [
      {
        path: ["answer", "shaded"],
        issue: "This puzzle's shading is chosen independently of its digits, so its answer must list its shaded cells",
      },
    ];
  }
  if (!independent && request.answer.shaded !== undefined) {
    return [
      {
        path: ["answer", "shaded"],
        issue: "Only an answer to a version 13 puzzle whose shaded digits are null can list shaded cells",
      },
    ];
  }
  return [];
}

/** Refuses a hint for a version 13 puzzle with shading, which the hint search cannot reason about. */
function hintShadingIssues(request: {
  readonly puzzle: { readonly version: number; readonly rules: object };
}): PathIssue[] {
  const { puzzle } = request;
  const shaded =
    puzzle.version === 13 &&
    "shading" in puzzle.rules &&
    (puzzle.rules.shading as ShapedShading | null) !== null;
  return shaded ? [{ path: ["puzzle", "rules", "shading"], issue: HINTS_UNAVAILABLE_WITH_SHADING }] : [];
}

/**
 * Checks that a hint request's entries fit its board: each on the board, on its own cell and not on
 * a given, with a digit from 1 to the board's side. The puzzle's own issues are reported by its
 * schema, so a board that is not square only has its cells checked.
 */
function entryIssues(request: {
  readonly puzzle: ShapedDigitPuzzle;
  readonly entries: ReadonlyArray<readonly [number, number]>;
}): PathIssue[] {
  const issues: PathIssue[] = [];
  const { width, height, givens } = request.puzzle;
  const cellCount = width * height;
  const given = new Set(givens.map(([cell]) => cell));
  const entered = new Set<number>();
  request.entries.forEach(([cell, digit], index) => {
    if (cell >= cellCount) {
      issues.push({
        path: ["entries", index, 0],
        issue: `Cell ${cell} is outside the board (0 to ${cellCount - 1})`,
      });
    } else if (given.has(cell)) {
      issues.push({
        path: ["entries", index, 0],
        issue: `Cell ${cell} has a given, so it cannot have an entry`,
      });
    } else if (entered.has(cell)) {
      issues.push({ path: ["entries", index, 0], issue: `Cell ${cell} has more than one entry` });
    } else {
      entered.add(cell);
    }
    if (width === height && digit > width) {
      issues.push({
        path: ["entries", index, 1],
        issue: `Digit ${digit} does not fit a ${width} by ${width} board (1 to ${width})`,
      });
    }
  });
  return issues;
}

/** The techniques a hint may name, simplest first. */
export const HINT_TECHNIQUES = [
  "naked-single",
  "hidden-single",
  "contradiction",
] as const satisfies readonly HintTechnique[];

/** The reasons a hint request may give no hint. */
export const NO_HINT_REASONS = [
  "complete",
  "conflict",
  "impossible",
  "stuck",
  "limit",
] as const satisfies readonly NoHintReason[];

export const RequestSchema = Schema.Union([
  Schema.Struct({
    op: Schema.Literal("solve"),
    puzzle: PuzzleDocumentSchema,
    limit: Schema.optionalKey(LimitSchema),
  }),
  Schema.Struct({
    op: Schema.Literal("check"),
    puzzle: PuzzleDocumentSchema,
    answer: AnswerSchema,
  }).check(Schema.makeFilter((request) => familyIssues(request))),
  Schema.Struct({
    op: Schema.Literal("hint"),
    puzzle: DigitPuzzleSchema,
    entries: Schema.Array(CellDigitSchema),
    limit: Schema.optionalKey(LimitSchema),
  }).check(
    Schema.makeFilter((request) => [...entryIssues(request), ...hintShadingIssues(request)]),
  ),
]);

const expectedSolutions = {
  none: [0, 0],
  unique: [1, 1],
  multiple: [2, 2],
  inconclusive: [0, 1],
} as const;

const HintMessageSchema = Schema.String.check(
  Schema.makeFilter((text) => text.trim() === "" ? "Expected an explanation for the hint result" : undefined),
);

export const ResponseSchema = Schema.Union([
  Schema.Struct({
    status: Schema.Literals(["none", "unique", "multiple", "inconclusive"]),
    solutions: Schema.Array(AnswerSchema),
  }).check(
    Schema.makeFilter(({ status, solutions }) => {
      const [min, max] = expectedSolutions[status];
      return solutions.length >= min && solutions.length <= max
        ? undefined
        : `A "${status}" result cannot carry ${solutions.length} solutions`;
    }),
  ),
  Schema.Struct({ status: Schema.Literal("valid") }),
  Schema.Struct({ status: Schema.Literals(["invalid", "error"]), message: Schema.String }),
  Schema.Struct({
    status: Schema.Literal("hint"),
    cell: CellIdSchema,
    digit: DigitSchema,
    technique: Schema.Literals(HINT_TECHNIQUES),
    message: HintMessageSchema,
  }),
  Schema.Struct({
    status: Schema.Literal("no-hint"),
    reason: Schema.Literals(NO_HINT_REASONS),
    message: HintMessageSchema,
  }),
]);

const strict = { onExcessProperty: "error", errors: "all" } as const;

// Decode only the version the file declares, so errors point to fields in that version.
const puzzleDecoders = {
  1: Schema.decodeUnknownSync(PuzzleV1Schema, strict),
  2: Schema.decodeUnknownSync(PuzzleV2Schema, strict),
  3: Schema.decodeUnknownSync(PuzzleV3Schema, strict),
  4: Schema.decodeUnknownSync(PuzzleV4Schema, strict),
  5: Schema.decodeUnknownSync(PuzzleV5Schema, strict),
  6: Schema.decodeUnknownSync(PuzzleV6Schema, strict),
  7: Schema.decodeUnknownSync(PuzzleV7Schema, strict),
  8: Schema.decodeUnknownSync(PuzzleV8Schema, strict),
  9: Schema.decodeUnknownSync(PuzzleV9Schema, strict),
  10: Schema.decodeUnknownSync(PuzzleV10Schema, strict),
  14: Schema.decodeUnknownSync(PuzzleV14Schema, strict),
} satisfies Record<Puzzle["version"], (input: unknown) => typeof PuzzleSchema.Type>;
const digitDecoders = {
  11: Schema.decodeUnknownSync(DigitPuzzleV11Schema, strict),
  12: Schema.decodeUnknownSync(DigitPuzzleV12Schema, strict),
  13: Schema.decodeUnknownSync(DigitPuzzleV13Schema, strict),
} satisfies Record<DigitPuzzle["version"], (input: unknown) => typeof DigitPuzzleSchema.Type>;
const decodeAnswerSchema = Schema.decodeUnknownSync(AnswerSchema, strict);
const decodeRequestSchema = Schema.decodeUnknownSync(RequestSchema, strict);
const decodeResponseSchema = Schema.decodeUnknownSync(ResponseSchema, strict);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Turns `["colors"][0][1]` into `colors[0][1]`. */
const formatPath = (path: string): string =>
  path.replace(/\["((?:[^"\\]|\\.)*)"\]/g, (_match, key: string) => `.${key}`).replace(/^\./, "");

/**
 * Rewrites the schema's report, where each message is followed by an indented `at <path>` line, as
 * one `- path: message` line per problem.
 */
function formatIssues(report: string): string {
  const lines: string[] = [];
  for (const line of report.split("\n")) {
    const location = /^\s+at (.*)$/.exec(line);
    if (location && lines.length > 0) {
      lines[lines.length - 1] = `- ${formatPath(location[1]!)}: ${lines.at(-1)!.slice(2)}`;
    } else {
      lines.push(`- ${line}`);
    }
  }
  return lines.join("\n");
}

function readable<T>(subject: string, decode: () => T): T {
  try {
    return decode();
  } catch (error) {
    if (Schema.isSchemaError(error)) {
      throw new Error(`Invalid ${subject}:\n${formatIssues(error.message)}`, { cause: error });
    }
    throw error;
  }
}

const copyColors = (colors: ReadonlyArray<readonly [number, CellColor[1]]>): CellColor[] =>
  colors.map(([cell, color]) => [cell, color]);

const copyEdges = (edges: ReadonlyArray<readonly [number, number, EdgeValue[2]]>): EdgeValue[] =>
  edges.map(([a, b, state]) => [a, b, state]);

const copyShape = (shape: {
  readonly cells: ReadonlyArray<readonly [number, number]>;
  readonly transformations: RegionShape["transformations"];
}): RegionShape => ({
  cells: shape.cells.map(([x, y]) => [x, y]),
  transformations: shape.transformations,
});

const copyRuns = (runs: {
  readonly ink: Runs["ink"];
  readonly rows: ReadonlyArray<ReadonlyArray<number> | null>;
  readonly columns: ReadonlyArray<ReadonlyArray<number> | null>;
}): Runs => ({
  ink: runs.ink,
  rows: runs.rows.map((line) => (line === null ? null : [...line])),
  columns: runs.columns.map((line) => (line === null ? null : [...line])),
});

const copyRelations = (
  relations: ReadonlyArray<readonly [number, number, RelationClue[2]]>,
): RelationClue[] => relations.map(([a, b, relation]) => [a, b, relation]);

/** `{ authorHints }` with a fresh list when the puzzle has hints, or nothing to spread. */
const copyAuthorHints = (puzzle: {
  readonly authorHints?: ReadonlyArray<string>;
}): { authorHints?: string[] } =>
  puzzle.authorHints === undefined ? {} : { authorHints: [...puzzle.authorHints] };

function copyPuzzle(puzzle: typeof PuzzleSchema.Type): Puzzle {
  const fields = {
    title: puzzle.title,
    ...copyAuthorHints(puzzle),
    width: puzzle.width,
    height: puzzle.height,
    holes: [...puzzle.holes],
    colors: copyColors(puzzle.colors),
    edges: copyEdges(puzzle.edges),
  };
  const rules = { alternate: puzzle.rules.alternate, regionSize: puzzle.rules.regionSize };
  if (puzzle.version === 1) return { version: 1, ...fields, rules };
  const answerMode = puzzle.answerMode;
  const relations = copyRelations(puzzle.relations);
  if (puzzle.version === 2) return { version: 2, ...fields, answerMode, relations, rules };
  const regionShape =
    puzzle.rules.regionShape === null ? null : copyShape(puzzle.rules.regionShape);
  if (puzzle.version === 3) {
    return { version: 3, ...fields, answerMode, relations, rules: { ...rules, regionShape } };
  }
  const { runs } = puzzle.rules;
  const rulesV4 = { ...rules, regionShape, runs: runs === null ? null : copyRuns(runs) };
  if (puzzle.version === 4) return { version: 4, ...fields, answerMode, relations, rules: rulesV4 };
  const areas = puzzle.areas.map(([cell, size]): AreaClue => [cell, size]);
  if (puzzle.version === 5) {
    return { version: 5, ...fields, answerMode, relations, areas, rules: rulesV4 };
  }
  const differences = puzzle.differences.map(([a, b, difference]): DifferenceClue => [
    a,
    b,
    difference,
  ]);
  if (puzzle.version === 6) {
    return { version: 6, ...fields, answerMode, relations, areas, differences, rules: rulesV4 };
  }
  const shapes = puzzle.shapes.map(([cell, shape]): ShapeClue => [cell, copyShape(shape)]);
  const v7 = { ...fields, answerMode, relations, areas, differences, shapes, rules: rulesV4 };
  if (puzzle.version === 7) return { version: 7, ...v7 };
  const counts = puzzle.counts.map(copyCount);
  if (puzzle.version === 8) return { version: 8, ...v7, counts };
  const chains = puzzle.chains.map(copyChain);
  if (puzzle.version === 9) return { version: 9, ...v7, counts, chains };
  const tileRuns = puzzle.tileRuns === null ? null : copyTileRuns(puzzle.tileRuns);
  if (puzzle.version === 10) return { version: 10, ...v7, counts, chains, tileRuns };
  return { version: 14, ...v7, counts, chains, tileRuns };
}

const copyTile = (tile: typeof TileSchema.Type): Tile =>
  tile.kind === "solid"
    ? { id: tile.id, kind: "solid", ink: tile.ink }
    : { id: tile.id, kind: tile.kind, top: tile.top, bottom: tile.bottom };

const copyCellTiles = (values: ReadonlyArray<readonly [number, string]>): CellTile[] =>
  values.map(([cell, value]) => [cell, value]);

const copyTileLine = (line: ReadonlyArray<readonly [number, string]> | null): TileLine =>
  line === null ? null : line.map(([length, tile]): TileRun => [length, tile]);

const copyTileRuns = (layer: typeof TileRunsSchema.Type | typeof TileRunsV14Schema.Type): TileRuns => ({
  background: layer.background,
  inks: layer.inks.map(({ id, color }) => ({ id, color })),
  tiles: layer.tiles.map(copyTile),
  fixed: copyCellTiles(layer.fixed),
  rows: layer.rows.map(copyTileLine),
  columns: layer.columns.map(copyTileLine),
});

const copyChain = (clue: {
  readonly cells: ReadonlyArray<number>;
  readonly steps: ReadonlyArray<ChainClue["steps"][number]>;
  readonly join: ChainClue["join"];
  readonly negate: boolean;
  readonly display: ChainClue["display"];
}): ChainClue => ({
  cells: [...clue.cells],
  steps: [...clue.steps],
  join: clue.join,
  negate: clue.negate,
  display: clue.display,
});

const copyCount = (clue: {
  readonly color: CountClue["color"];
  readonly count: number;
  readonly target: ShapedTarget;
  readonly display: CountClue["display"];
}): CountClue => ({
  color: clue.color,
  count: clue.count,
  target:
    clue.target.kind === "path"
      ? { kind: "path", cells: [...clue.target.cells] }
      : { kind: clue.target.kind, index: clue.target.index },
  display: clue.display,
});

const copyDigits = (digits: ReadonlyArray<readonly [number, number]>): CellDigit[] =>
  digits.map(([cell, digit]) => [cell, digit]);

function copyAnswer(answer: typeof AnswerSchema.Type): Answer {
  const copy: Answer = { colors: copyColors(answer.colors), edges: copyEdges(answer.edges) };
  if (answer.tiles !== undefined) copy.tiles = copyCellTiles(answer.tiles);
  if (answer.digits !== undefined) copy.digits = copyDigits(answer.digits);
  if (answer.shaded !== undefined) copy.shaded = [...answer.shaded];
  return copy;
}

function copyDigitPuzzle(puzzle: typeof DigitPuzzleSchema.Type): DigitPuzzle {
  const { boxes } = puzzle.rules;
  const fields = {
    title: puzzle.title,
    ...copyAuthorHints(puzzle),
    // The schema has checked that both sides are 4 or 9.
    width: puzzle.width as DigitPuzzle["width"],
    height: puzzle.height as DigitPuzzle["height"],
    givens: copyDigits(puzzle.givens),
  };
  const box = boxes === null ? null : { width: boxes.width, height: boxes.height };
  if (puzzle.version === 11) return { version: 11, ...fields, rules: { boxes: box } };
  const groups = puzzle.rules.groups.map((group) => [...group]);
  if (puzzle.version === 12) return { version: 12, ...fields, rules: { boxes: box, groups } };
  const { shading } = puzzle.rules;
  return {
    version: 13,
    ...fields,
    rules: { boxes: box, groups, shading: shading === null ? null : copyShading(shading) },
  };
}

const copyShadingLine = (line: ReadonlyArray<number> | null): number[] | null =>
  line === null ? null : [...line];

const copyShading = (shading: ShapedShading): DigitShading => ({
  rows: shading.rows.map(copyShadingLine),
  columns: shading.columns.map(copyShadingLine),
  digits: shading.digits === null ? null : [...shading.digits],
});

const copyDocument = (
  puzzle: typeof PuzzleSchema.Type | typeof DigitPuzzleSchema.Type,
): PuzzleDocument =>
  puzzle.version === 11 || puzzle.version === 12 || puzzle.version === 13
    ? copyDigitPuzzle(puzzle)
    : copyPuzzle(puzzle);

/** "1, 2, 3 and 4" */
const listVersions = (versions: readonly number[]): string =>
  `${versions.slice(0, -1).join(", ")} and ${versions.at(-1)}`;

const isSupportedVersion = (version: unknown): version is (typeof PUZZLE_VERSIONS)[number] =>
  (PUZZLE_VERSIONS as readonly unknown[]).includes(version);

const isDigitVersion = (version: unknown): version is DigitPuzzle["version"] =>
  (DIGIT_PUZZLE_VERSIONS as readonly unknown[]).includes(version);

const unsupported = (version: unknown, versions: readonly number[]): Error =>
  new Error(
    `Unsupported puzzle version ${JSON.stringify(version)}: this version of Logic Grids reads puzzle versions ${listVersions(versions)}`,
  );

/** The version an input declares, or `undefined` when it has none to read. */
const declaredVersion = (input: unknown): unknown =>
  isRecord(input) && "version" in input ? input.version : undefined;

/**
 * Validates untrusted data, such as a parsed puzzle file of any supported version, and returns a
 * fresh `Puzzle` of the same version. Throws an `Error` whose message lists every problem found, or
 * names an unsupported version. A missing version fails validation.
 */
export function decodePuzzle(input: unknown): Puzzle {
  // For a missing version, use the first schema to report the missing field.
  const version = declaredVersion(input) ?? 1;
  if (isDigitVersion(version)) {
    throw new Error(
      `Puzzle version ${version} is a digit puzzle, not a color and region puzzle (versions ${listVersions(PUZZLE_VERSIONS)}); read it with decodeDocument or decodeDigitPuzzle`,
    );
  }
  if (!isSupportedVersion(version)) throw unsupported(version, PUZZLE_VERSIONS);
  return copyPuzzle(readable("puzzle", () => puzzleDecoders[version](input)));
}

/**
 * Validates untrusted data as a digit puzzle, version 11 to 13, and returns a fresh `DigitPuzzle` of
 * the same version. Throws an `Error` that lists every problem found, or that names a color and
 * region version or an unsupported one. A missing version fails validation as version 13.
 */
export function decodeDigitPuzzle(input: unknown): DigitPuzzle {
  const version = declaredVersion(input) ?? DIGIT_PUZZLE_VERSION;
  if (isSupportedVersion(version)) {
    throw new Error(
      `Puzzle version ${version} is a color and region puzzle, not a digit puzzle (versions ${listVersions(DIGIT_PUZZLE_VERSIONS)}); read it with decodeDocument or decodePuzzle`,
    );
  }
  if (!isDigitVersion(version)) throw unsupported(version, DIGIT_PUZZLE_VERSIONS);
  return copyDigitPuzzle(readable("puzzle", () => digitDecoders[version](input)));
}

/**
 * Validates untrusted data, such as a parsed puzzle file of any supported version, and returns a
 * fresh document of the same version: a `DigitPuzzle` for versions 11 to 13 and a `Puzzle`
 * otherwise.
 * Throws an `Error` that lists every problem found or names an unsupported version. A missing
 * version fails validation as a version 1 puzzle.
 */
export function decodeDocument(input: unknown): PuzzleDocument {
  const version = declaredVersion(input) ?? 1;
  if (isDigitVersion(version)) return decodeDigitPuzzle(input);
  if (!isSupportedVersion(version)) throw unsupported(version, DOCUMENT_VERSIONS);
  return decodePuzzle(input);
}

/** Validates an answer's structure. Whether it fits a particular puzzle is the engine's check. */
export function decodeAnswer(input: unknown): Answer {
  return copyAnswer(readable("answer", () => decodeAnswerSchema(input)));
}

export function decodeRequest(input: unknown): Request {
  const request = readable("engine request", () => decodeRequestSchema(input));
  if (request.op === "check") {
    return {
      op: "check",
      puzzle: copyDocument(request.puzzle),
      answer: copyAnswer(request.answer),
    } satisfies CheckRequest;
  }
  if (request.op === "hint") {
    const hint: HintRequest = {
      op: "hint",
      puzzle: copyDigitPuzzle(request.puzzle),
      entries: copyDigits(request.entries),
    };
    if (request.limit !== undefined) hint.limit = request.limit;
    return hint;
  }
  const solve: SolveRequest = { op: "solve", puzzle: copyDocument(request.puzzle) };
  if (request.limit !== undefined) solve.limit = request.limit;
  return solve;
}

export function decodeResponse(input: unknown): Response {
  const response = readable("engine response", () => decodeResponseSchema(input));
  switch (response.status) {
    case "valid":
      return { status: "valid" };
    case "invalid":
    case "error":
      return { status: response.status, message: response.message };
    case "hint": {
      const { cell, digit, technique, message } = response;
      return { status: "hint", cell, digit, technique, message };
    }
    case "no-hint":
      return { status: "no-hint", reason: response.reason, message: response.message };
    default:
      return { status: response.status, solutions: response.solutions.map(copyAnswer) };
  }
}
