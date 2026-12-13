import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Answer, Puzzle, SolveResponse } from "../src/index.ts";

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
