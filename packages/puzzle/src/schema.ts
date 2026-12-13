import { Schema } from "effect";
import type {
  Answer,
  CellColor,
  CheckRequest,
  EdgeValue,
  Puzzle,
  Request,
  Response,
  SolveRequest,
} from "./types.ts";

export const PUZZLE_VERSION = 1;
export const MAX_DIMENSION = 8;
export const MAX_REGION_SIZE = 64;
export const MAX_TITLE_LENGTH = 100;

const CellIdSchema = Schema.Int.check(
  Schema.isGreaterThanOrEqualTo(0, { message: "Expected a cell ID (an integer of at least 0)" }),
);

const ColorSchema = Schema.Literals(["blue", "yellow"]);
const EdgeStateSchema = Schema.Literals(["open", "border"]);

export const CellColorSchema = Schema.Tuple([CellIdSchema, ColorSchema]);
export const EdgeValueSchema = Schema.Tuple([CellIdSchema, CellIdSchema, EdgeStateSchema]);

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

export const RulesSchema = Schema.Struct({
  alternate: Schema.Boolean,
  regionSize: Schema.NullOr(
    Schema.Int.check(
      Schema.isBetween(
        { minimum: 1, maximum: MAX_REGION_SIZE },
        { message: `Expected null or an integer from 1 to ${MAX_REGION_SIZE}` },
      ),
    ),
  ),
});

type PathIssue = { path: ReadonlyArray<PropertyKey>; issue: string };

interface ShapedPuzzle {
  readonly width: number;
  readonly height: number;
  readonly holes: ReadonlyArray<number>;
  readonly colors: ReadonlyArray<readonly [number, string]>;
  readonly edges: ReadonlyArray<readonly [number, number, string]>;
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

  const edges = new Set<number>();
  puzzle.edges.forEach(([a, b], index) => {
    const problem = describeCell(a) ?? describeCell(b);
    if (problem !== undefined) {
      issues.push({ path: ["edges", index], issue: problem });
    } else if (a >= b) {
      issues.push({
        path: ["edges", index],
        issue: `Edge ${a}-${b} must list the lower cell ID first, as ${Math.min(a, b)}-${Math.max(a, b)}`,
      });
    } else if (!areNeighbors(width, a, b)) {
      issues.push({ path: ["edges", index], issue: `Cells ${a} and ${b} do not share a side` });
    } else if (edges.has(a * cellCount + b)) {
      issues.push({ path: ["edges", index], issue: `Edge ${a}-${b} has more than one clue` });
    } else {
      edges.add(a * cellCount + b);
    }
  });

  return issues;
}

/** Whether cells `a < b` share a side on a board `width` cells wide. */
export function areNeighbors(width: number, a: number, b: number): boolean {
  return (b === a + 1 && a % width !== width - 1) || b === a + width;
}

export const PuzzleSchema = Schema.Struct({
  version: Schema.Literal(PUZZLE_VERSION),
  title: TitleSchema,
  width: DimensionSchema,
  height: DimensionSchema,
  holes: Schema.Array(CellIdSchema),
  colors: Schema.Array(CellColorSchema),
  edges: Schema.Array(EdgeValueSchema),
  rules: RulesSchema,
}).check(Schema.makeFilter((puzzle) => referenceIssues(puzzle)));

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

const decodePuzzleSchema = Schema.decodeUnknownSync(PuzzleSchema, strict);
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

function copyPuzzle(puzzle: typeof PuzzleSchema.Type): Puzzle {
  return {
    version: puzzle.version,
    title: puzzle.title,
    width: puzzle.width,
    height: puzzle.height,
    holes: [...puzzle.holes],
    colors: copyColors(puzzle.colors),
    edges: copyEdges(puzzle.edges),
    rules: { alternate: puzzle.rules.alternate, regionSize: puzzle.rules.regionSize },
  };
}

function copyAnswer(answer: typeof AnswerSchema.Type): Answer {
  return { colors: copyColors(answer.colors), edges: copyEdges(answer.edges) };
}

/**
 * Validates untrusted data, such as a parsed puzzle file, and returns a fresh `Puzzle`. Throws an
 * `Error` whose message lists every problem found, or names an unsupported version.
 */
export function decodePuzzle(input: unknown): Puzzle {
  if (isRecord(input) && "version" in input && input.version !== PUZZLE_VERSION) {
    throw new Error(
      `Unsupported puzzle version ${JSON.stringify(input.version)}: this version of Logic Grids reads version ${PUZZLE_VERSION} files`,
    );
  }
  return copyPuzzle(readable("puzzle", () => decodePuzzleSchema(input)));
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
