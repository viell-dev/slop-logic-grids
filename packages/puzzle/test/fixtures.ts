import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  isDigitPuzzle,
  type Answer,
  type DigitPuzzle,
  type HintTechnique,
  type NoHintReason,
  type Puzzle,
  type PuzzleDocument,
  type SolveResponse,
} from "../src/index.ts";

export const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const fixturesDir = new URL("../../../fixtures/", import.meta.url);

export const readFixtureText = (name: string): string =>
  readFileSync(new URL(name, fixturesDir), "utf8");

export const readFixture = <T = unknown>(name: string): T => JSON.parse(readFixtureText(name)) as T;

export const puzzleFiles = ["multiple.json", "unique.json", "none.json"] as const;

export const expected = readFixture<Record<(typeof puzzleFiles)[number], SolveResponse>>(
  "expected.json",
);

export const malformed = readFixture<Array<{ name: string; input: unknown }>>("malformed.json");

export const accepted = readFixture<Array<{ name: string; input: unknown }>>("accepted.json");

export interface ModeCase {
  name: string;
  puzzle: Puzzle;
  status: "none" | "unique" | "multiple";
}

/** Version 2 puzzles from the answer mode examples, with the solve status each must get. */
export const modes = readFixture<ModeCase[]>("modes.json");

/** Version 3 puzzles with region shape and size rules, with the solve status each must get. */
export const shapes = readFixture<ModeCase[]>("shapes.json");

/** Version 4 puzzles with row and column run clues, with the solve status each must get. */
export const runs = readFixture<ModeCase[]>("runs.json");

/** Version 5 puzzles with area clues, with the solve status each must get. */
export const areas = readFixture<ModeCase[]>("areas.json");

/** Version 6 puzzles with size difference clues, with the solve status each must get. */
export const differences = readFixture<ModeCase[]>("differences.json");

/** Version 7 puzzles with shape clues, with the solve status each must get. */
export const cellShapes = readFixture<ModeCase[]>("cell-shapes.json");

/** Version 8 puzzles with count clues, with the solve status each must get. */
export const counts = readFixture<ModeCase[]>("counts.json");

/** Version 9 puzzles with path conditions, with the solve status each must get. */
export const chains = readFixture<ModeCase[]>("chains.json");

/** Version 10 puzzles with tile runs, or without them, with the solve status each must get. */
export const tiles = readFixture<ModeCase[]>("tiles.json");

export interface LargeGridCase {
  name: string;
  /** A version 14 puzzle, or for `"error"` any input that no decoder accepts. */
  puzzle: Record<string, unknown>;
  status: "none" | "unique" | "multiple" | "error";
}

/**
 * Version 14 boards up to 25 by 25, and inputs that exceed a version's limits, with the solve
 * status each must get. `"error"` means every decoder and the engine refuse the input.
 */
export const largeGrids = readFixture<LargeGridCase[]>("large-grids.json");

export interface CheckCase {
  name: string;
  puzzle: string | Puzzle;
  answer: Answer;
  status: "valid" | "invalid" | "error";
}

export const checks = readFixture<CheckCase[]>("checks.json");

export const checkPuzzle = (entry: CheckCase): unknown =>
  typeof entry.puzzle === "string" ? readFixture(entry.puzzle) : entry.puzzle;

/** Solutions in a canonical order, so that results can be compared regardless of search order. */
export const sortSolutions = (solutions: Answer[]): Answer[] =>
  [...solutions].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

/** Narrows a decoded request's document to a color and region puzzle, failing on a digit puzzle. */
export function colorPuzzle(document: PuzzleDocument): Puzzle {
  if (isDigitPuzzle(document)) throw new Error(`Expected a color and region puzzle, not ${document.title}`);
  return document;
}

export interface DigitCase {
  name: string;
  puzzle: DigitPuzzle;
  status: "none" | "unique" | "multiple";
}

/** Version 11 digit puzzles, with the solve status each must get. */
export const digits = readFixture<DigitCase[]>("digits.json");

/**
 * Digit puzzles about custom groups, mostly version 12, with the solve status each must get. The
 * first three are the acceptance examples Three and two, Four hooks and Crossing nine.
 */
export const digitGroupCases = readFixture<DigitCase[]>("digit-groups.json");

/**
 * Version 13 digit puzzles with shading run clues, and a few without, with the solve status each
 * must get. The first is the acceptance example Even picture.
 */
export const digitRunCases = readFixture<DigitCase[]>("digit-runs.json");

export interface DigitCheckCase {
  name: string;
  /** A digit puzzle, or a color and region puzzle for answers that wrongly carry digits. */
  puzzle: PuzzleDocument;
  answer: unknown;
  status: "valid" | "invalid" | "error";
}

/** Answers to check against digit puzzles of both versions, and digit answers sent to other puzzles. */
export const digitChecks = readFixture<DigitCheckCase[]>("digit-checks.json");

/** Inputs that are not valid puzzle documents, most of them close to version 11 or 12. */
export const digitMalformed = readFixture<Array<{ name: string; puzzle: unknown }>>(
  "digit-malformed.json",
);

export const digitCase = (name: string): DigitCase => {
  const entry = [...digits, ...digitGroupCases, ...digitRunCases].find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No digit puzzle named ${name}`);
  return entry;
};

export interface DigitHintCase {
  name: string;
  /** Sent to the engine exactly as written; error cases are malformed on purpose. */
  request: Record<string, unknown>;
  /**
   * The result the engine must give. A hint pins `cell` and `digit` only when its technique allows
   * one placement on that board; otherwise any placement the technique proves is correct.
   */
  expected:
    | { status: "hint"; technique: HintTechnique; cell?: number; digit?: number }
    | { status: "no-hint"; reason: NoHintReason }
    | { status: "error" };
}

/** Hint requests for digit puzzles, shared with the Rust tests. */
export const digitHints = readFixture<DigitHintCase[]>("digit-hints.json");

export const digitHint = (name: string): DigitHintCase => {
  const entry = digitHints.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No hint case named ${name}`);
  return entry;
};

export interface AuthorHintCase {
  name: string;
  /** A puzzle object of any version, with or without a valid `authorHints` list. */
  puzzle: Record<string, unknown>;
  /** Whether every document decoder and the engine accept the puzzle. */
  valid: boolean;
}

/** Puzzles of every version with written hints, valid or not, shared with the Rust tests. */
export const authorHintCases = readFixture<AuthorHintCase[]>("author-hints.json");
