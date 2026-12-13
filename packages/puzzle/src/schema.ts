import { Schema } from "effect";
import type {
  Answer,
  AnswerMode,
  CellColor,
  CheckRequest,
  EdgeValue,
  Puzzle,
  RegionShape,
  RelationClue,
  Request,
  Response,
  SolveRequest,
} from "./types.ts";

/** Every puzzle file version this package reads, oldest first. */
export const PUZZLE_VERSIONS = [1, 2, 3] as const;
/** The newest puzzle file version, which new puzzles should use. */
export const PUZZLE_VERSION = 3;
export const ANSWER_MODES = ["colors", "borders", "both"] as const satisfies readonly AnswerMode[];
export const MAX_DIMENSION = 8;
export const MAX_REGION_SIZE = 64;
export const MAX_TITLE_LENGTH = 100;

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

const DimensionSchema = Schema.Int.check(
  Schema.isBetween(
    { minimum: 1, maximum: MAX_DIMENSION },
    { message: `Expected an integer from 1 to ${MAX_DIMENSION}` },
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

const RegionSizeSchema = Schema.NullOr(
  Schema.Int.check(
    Schema.isBetween(
      { minimum: 1, maximum: MAX_REGION_SIZE },
      { message: `Expected null or an integer from 1 to ${MAX_REGION_SIZE}` },
    ),
  ),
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

export const RulesV3Schema = Schema.Struct({
  alternate: Schema.Boolean,
  regionSize: RegionSizeSchema,
  regionShape: Schema.NullOr(RegionShapeSchema),
});

type PathIssue = { path: ReadonlyArray<PropertyKey>; issue: string };

type ShapedPair = readonly [number, number, string];

interface ShapedPuzzle {
  readonly width: number;
  readonly height: number;
  readonly holes: ReadonlyArray<number>;
  readonly colors: ReadonlyArray<readonly [number, string]>;
  readonly edges: ReadonlyArray<ShapedPair>;
  readonly relations?: ReadonlyArray<ShapedPair>;
}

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

  return issues;
}

interface ShapedPuzzleV2 extends ShapedPuzzle {
  readonly answerMode: AnswerMode;
  readonly relations: ReadonlyArray<ShapedPair>;
  readonly rules: {
    readonly alternate: boolean;
    readonly regionSize: number | null;
    readonly regionShape?: unknown;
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
  }
  return issues;
}

/** Whether cells `a < b` share a side on a board `width` cells wide. */
export function areNeighbors(width: number, a: number, b: number): boolean {
  return (b === a + 1 && a % width !== width - 1) || b === a + width;
}

const commonPuzzleFields = {
  title: TitleSchema,
  width: DimensionSchema,
  height: DimensionSchema,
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

export const PuzzleSchema = Schema.Union([PuzzleV1Schema, PuzzleV2Schema, PuzzleV3Schema]);

export const AnswerSchema = Schema.Struct({
  colors: Schema.Array(CellColorSchema),
  edges: Schema.Array(EdgeValueSchema),
});

const LimitSchema = Schema.Int.check(
  Schema.isBetween(
    { minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    { message: "Expected a positive integer node budget" },
  ),
);

export const RequestSchema = Schema.Union([
  Schema.Struct({
    op: Schema.Literal("solve"),
    puzzle: PuzzleSchema,
    limit: Schema.optionalKey(LimitSchema),
  }),
  Schema.Struct({ op: Schema.Literal("check"), puzzle: PuzzleSchema, answer: AnswerSchema }),
]);

const expectedSolutions = {
  none: [0, 0],
  unique: [1, 1],
  multiple: [2, 2],
  inconclusive: [0, 1],
} as const;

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
]);

const strict = { onExcessProperty: "error", errors: "all" } as const;

const decodePuzzleV1Schema = Schema.decodeUnknownSync(PuzzleV1Schema, strict);
const decodePuzzleV2Schema = Schema.decodeUnknownSync(PuzzleV2Schema, strict);
const decodePuzzleV3Schema = Schema.decodeUnknownSync(PuzzleV3Schema, strict);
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

const copyRelations = (
  relations: ReadonlyArray<readonly [number, number, RelationClue[2]]>,
): RelationClue[] => relations.map(([a, b, relation]) => [a, b, relation]);

function copyPuzzle(puzzle: typeof PuzzleSchema.Type): Puzzle {
  const fields = {
    title: puzzle.title,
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
  const { regionShape } = puzzle.rules;
  return {
    version: 3,
    ...fields,
    answerMode,
    relations,
    rules: { ...rules, regionShape: regionShape === null ? null : copyShape(regionShape) },
  };
}

function copyAnswer(answer: typeof AnswerSchema.Type): Answer {
  return { colors: copyColors(answer.colors), edges: copyEdges(answer.edges) };
}

/** "1, 2 and 3" */
const supportedVersions = `${PUZZLE_VERSIONS.slice(0, -1).join(", ")} and ${PUZZLE_VERSIONS.at(-1)}`;

const isSupportedVersion = (version: unknown): version is (typeof PUZZLE_VERSIONS)[number] =>
  (PUZZLE_VERSIONS as readonly unknown[]).includes(version);

/**
 * Validates untrusted data, such as a parsed puzzle file of any supported version, and returns a
 * fresh `Puzzle` of the same version. Throws an `Error` whose message lists every problem found, or
 * names an unsupported version. A missing version fails validation.
 */
export function decodePuzzle(input: unknown): Puzzle {
  if (isRecord(input) && "version" in input && !isSupportedVersion(input.version)) {
    throw new Error(
      `Unsupported puzzle version ${JSON.stringify(input.version)}: this version of Logic Grids reads puzzle versions ${supportedVersions}`,
    );
  }
  const version = isRecord(input) ? input.version : undefined;
  const decode =
    version === 3
      ? decodePuzzleV3Schema
      : version === 2
        ? decodePuzzleV2Schema
        : decodePuzzleV1Schema;
  return copyPuzzle(readable("puzzle", () => decode(input)));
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
      puzzle: copyPuzzle(request.puzzle),
      answer: copyAnswer(request.answer),
    } satisfies CheckRequest;
  }
  const solve: SolveRequest = { op: "solve", puzzle: copyPuzzle(request.puzzle) };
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
    default:
      return { status: response.status, solutions: response.solutions.map(copyAnswer) };
  }
}
