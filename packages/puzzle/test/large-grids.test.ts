import { readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  activeCells,
  areNeighbors,
  countCells,
  decodeDocument,
  decodePuzzle,
  decodeRequest,
  formatPuzzle,
  internalEdges,
  LEGACY_MAX_DIMENSION,
  MAX_COUNT,
  MAX_DIFFERENCE,
  MAX_DIMENSION,
  MAX_PATH_CELLS,
  MAX_REGION_SIZE,
  MAX_RUN_LENGTH,
  MAX_RUNS_PER_LINE,
  PUZZLE_VERSION,
  PUZZLE_VERSIONS,
  tileRunsOf,
} from "../src/index.ts";
import type { Puzzle, PuzzleV10, PuzzleV14 } from "../src/index.ts";
import { enumerateAnswers, statusOf } from "./enumerate.ts";
import { largeGrids, tiles } from "./fixtures.ts";
import { largeCase, largePuzzle, multipleAnswers, uniqueAnswers, witnessIssue } from "./large-grids.ts";

const messageOf = (decode: (input: unknown) => unknown, input: unknown): string => {
  try {
    decode(input);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("The input decoded");
};

const invalid = (...lines: string[]): string => `Invalid puzzle:\n${lines.map((line) => `- ${line}`).join("\n")}`;

const valid = largeGrids.filter((entry) => entry.status !== "error");
const refused = largeGrids.filter((entry) => entry.status === "error");

describe("version 14 limits", () => {
  it("makes version 14 the version for new puzzles, on boards up to 25 by 25", () => {
    expect(PUZZLE_VERSIONS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14]);
    expect(PUZZLE_VERSION).toBe(14);
    expect(MAX_DIMENSION).toBe(25);
    expect(LEGACY_MAX_DIMENSION).toBe(8);
    expect(MAX_RUN_LENGTH).toBe(25);
    expect(MAX_RUNS_PER_LINE).toBe(25);
  });

  it("keeps every limit that does not depend on the board's side", () => {
    expect(MAX_REGION_SIZE).toBe(64);
    expect(MAX_DIFFERENCE).toBe(63);
    expect(MAX_COUNT).toBe(64);
    expect(MAX_PATH_CELLS).toBe(64);
  });

  it("has the version 10 fields in the types", () => {
    expectTypeOf<Omit<PuzzleV14, "version">>().toEqualTypeOf<Omit<PuzzleV10, "version">>();
    expectTypeOf<PuzzleV14["version"]>().toEqualTypeOf<14>();
    expectTypeOf<PuzzleV14>().toExtend<Puzzle>();
  });
});

describe("the shared large grid file", () => {
  it("has unique names, every status, and version 14 for every puzzle a decoder accepts", () => {
    expect(new Set(largeGrids.map(({ name }) => name)).size).toBe(largeGrids.length);
    expect(new Set(largeGrids.map(({ status }) => status))).toEqual(new Set(["unique", "none", "multiple", "error"]));
    for (const entry of valid) expect(entry.puzzle.version, entry.name).toBe(14);
    const sides = valid.map(({ puzzle }) => [puzzle.width, puzzle.height]);
    expect(sides).toContainEqual([20, 15]);
    expect(sides).toContainEqual([25, 25]);
    expect(sides).toContainEqual([1, 1]);
  });

  it("lists the issue's fully clued blue frame, as the README shows it", () => {
    const frame = largePuzzle("Blue frame, twenty by fifteen");
    expect(frame.rules.runs).toEqual({
      ink: "blue",
      rows: [[20], ...Array.from({ length: 13 }, () => [1, 1]), [20]],
      columns: [[15], ...Array.from({ length: 18 }, () => [1, 1]), [15]],
    });
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
    const example = /### Version 14\n[\s\S]*?```json\n([\s\S]*?)```/.exec(readme)?.[1];
    expect(example).toBe(formatPuzzle(frame));
  });

  it("gives every unique case its answer and every multiple case two answers", () => {
    expect(Object.keys(uniqueAnswers).sort()).toEqual(valid.filter((entry) => entry.status === "unique").map(({ name }) => name).sort());
    expect(Object.keys(multipleAnswers).sort()).toEqual(valid.filter((entry) => entry.status === "multiple").map(({ name }) => name).sort());
  });
});

describe("version 14 files", () => {
  it.each(valid.map((entry) => [entry.name, entry.puzzle] as const))("decodes %s and round-trips it", (_name, input) => {
    const puzzle = decodePuzzle(input);
    expect(puzzle).toEqual(input);
    expect(decodeDocument(input)).toEqual(puzzle);
    expect(decodeRequest({ op: "solve", puzzle: input })).toEqual({ op: "solve", puzzle });
    const text = formatPuzzle(puzzle);
    expect(JSON.parse(text)).toEqual(input);
    expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
  });

  it("writes version 14 exactly as version 10 apart from the version", () => {
    for (const entry of tiles) {
      const v10 = decodePuzzle(entry.puzzle) as PuzzleV10;
      const v14 = decodePuzzle({ ...entry.puzzle, version: 14 });
      expect(v14).toEqual({ ...v10, version: 14 });
      expect(formatPuzzle(v14)).toBe(formatPuzzle(v10).replace('"version": 10,', '"version": 14,'));
      expect(tileRunsOf(v14)).toEqual(tileRunsOf(v10));
    }
  });

  it("keeps a version 10 file that fits its limits as version 10", () => {
    const small = { ...largeCase("Three by two as version 14").puzzle, version: 10 };
    expect(decodePuzzle(small).version).toBe(10);
    expect(formatPuzzle(decodePuzzle(small))).toContain('"version": 10,');
  });
});

describe("malformed large grids", () => {
  it.each(refused.map((entry) => [entry.name, entry.puzzle] as const))("refuses %s in every decoder", (_name, input) => {
    expect(messageOf(decodePuzzle, input)).toMatch(/^Invalid puzzle:\n- /);
    expect(messageOf(decodeDocument, input)).toMatch(/^Invalid puzzle:\n- /);
    expect(() => decodeRequest({ op: "solve", puzzle: input })).toThrow(Error);
  });

  const messageFor = (name: string): string => messageOf(decodePuzzle, largeCase(name).puzzle);

  it("keeps the version 10 limits of 8 cells per side, 8 runs per line and runs of 8", () => {
    expect(messageFor("Version 10 nine by one")).toBe(invalid("width: Expected an integer from 1 to 8"));
    expect(messageFor("Version 10 with a run of nine")).toBe(invalid("rules.runs.rows[0][0]: Expected a run length from 1 to 8"));
    expect(messageFor("Version 10 with nine runs in a line")).toBe(invalid("rules.runs.rows[0]: Expected at most 8 runs in one line"));
    expect(messageFor("Version 10 with a tile run of nine")).toBe(invalid("tileRuns.rows[0][0][0]: Expected a run length from 1 to 8"));
    expect(messageFor("Version 10 with nine tile runs in a line")).toBe(invalid("tileRuns.rows[0]: Expected at most 8 runs in one line"));
    expect(messageFor("Version 10 at twenty by fifteen")).toMatch(/^Invalid puzzle:\n- width: Expected an integer from 1 to 8\n- height: /);
  });

  it("refuses sides, runs and run counts above 25 in version 14", () => {
    expect(messageFor("Width twenty-six")).toBe(invalid("width: Expected an integer from 1 to 25"));
    expect(messageFor("Height twenty-six")).toBe(invalid("height: Expected an integer from 1 to 25"));
    expect(messageFor("Height zero")).toBe(invalid("height: Expected an integer from 1 to 25"));
    expect(messageFor("Run of twenty-six")).toBe(invalid("rules.runs.rows[0][0]: Expected a run length from 1 to 25"));
    expect(messageFor("Twenty-six runs in a line")).toBe(invalid("rules.runs.rows[0]: Expected at most 25 runs in one line"));
    expect(messageFor("Tile run of twenty-six")).toBe(invalid("tileRuns.rows[0][0][0]: Expected a run length from 1 to 25"));
    expect(messageFor("Twenty-six tile runs in a line")).toBe(invalid("tileRuns.rows[0]: Expected at most 25 runs in one line"));
    expect(messageFor("Fourteen row clues for fifteen rows")).toBe(
      invalid("rules.runs.rows: Expected 15 row clues, one per row, but found 14"),
    );
  });

  it("checks cells, sides and lines against a 25 by 25 board", () => {
    expect(messageFor("Color clue on cell 625")).toBe(invalid("colors[0][0]: Cell 625 is outside the board (0 to 624)"));
    expect(messageFor("Hole on cell 625")).toBe(invalid("holes[0]: Cell 625 is outside the board (0 to 624)"));
    expect(messageFor("Fixed tile on cell 625")).toBe(invalid("tileRuns.fixed[0][0]: Cell 625 is outside the board (0 to 624)"));
    expect(messageFor("Edge wrapping from cell 24 to 25")).toBe(invalid("edges[0]: Cells 24 and 25 do not share a side"));
    expect(messageFor("Edge from cell 624 to 625")).toBe(invalid("edges[0]: Cell 625 is outside the board (0 to 624)"));
    expect(messageFor("Count clue on row twenty-five")).toBe(
      invalid("counts[0].target.index: Row 25 is outside the board (rows 0 to 24)"),
    );
  });

  it("keeps the limits that do not depend on the board's side", () => {
    expect(messageFor("Region size sixty-five")).toBe(invalid("rules.regionSize: Expected null or an integer from 1 to 64"));
    expect(messageFor("Area sixty-five")).toBe(invalid("areas[0][1]: Expected an integer from 1 to 64"));
    expect(messageFor("Difference sixty-four")).toBe(invalid("differences[0][2]: Expected an integer from 0 to 63"));
    expect(messageFor("Count sixty-five")).toBe(invalid("counts[0].count: Expected an integer from 0 to 64"));
    expect(messageFor("Path of sixty-five cells")).toBe(invalid("counts[0].target.cells: Expected a path of at most 64 cells"));
    expect(messageFor("Shape template beyond its eight by eight grid")).toBe(
      invalid("shapes[0][1].cells[0][0]: Expected an integer from 0 to 7"),
    );
  });

  it("requires exactly the version 10 fields", () => {
    expect(messageFor("Version 14 without tileRuns")).toBe(invalid("tileRuns: Missing key"));
    expect(messageFor("Version 14 with an excess property")).toBe(invalid("givens: Expected no excess property"));
  });
});

describe("geometry of a 25 by 25 board", () => {
  const board = largePuzzle("Blank twenty-five by twenty-five colors");
  const holed = largePuzzle("Hole in the last of six hundred and twenty-five cells");

  it("numbers cells up to 624 and lists 1,200 internal edges", () => {
    expect(activeCells(board)).toHaveLength(625);
    expect(activeCells(board).at(-1)).toBe(624);
    const edges = internalEdges(board);
    expect(edges).toHaveLength(2 * 25 * 24);
    expect(edges.at(-1)).toEqual([623, 624]);
    expect(edges).toContainEqual([599, 624]);
    expect(edges).not.toContainEqual([24, 25]);
  });

  it("leaves a hole out of the cells, edges and lines", () => {
    expect(activeCells(holed)).toHaveLength(624);
    expect(internalEdges(holed)).toHaveLength(1200 - 2);
    expect(countCells(holed, { kind: "row", index: 24 })).toEqual(Array.from({ length: 24 }, (_, step) => 600 + step));
    expect(countCells(holed, { kind: "column", index: 24 })).toEqual(Array.from({ length: 24 }, (_, step) => 24 + 25 * step));
  });

  it("tells sides from row wraps on wide boards", () => {
    expect(areNeighbors(25, 623, 624)).toBe(true);
    expect(areNeighbors(25, 599, 624)).toBe(true);
    expect(areNeighbors(25, 24, 25)).toBe(false);
    expect(areNeighbors(20, 19, 20)).toBe(false);
    expect(areNeighbors(20, 279, 299)).toBe(true);
  });
});

describe("answers to large grids", () => {
  it.each(Object.entries(uniqueAnswers))("accepts the hand-built answer to %s", (name, build) => {
    const puzzle = largePuzzle(name);
    expect(witnessIssue(puzzle, build(puzzle))).toBeUndefined();
  });

  it.each(Object.entries(multipleAnswers))("accepts two distinct hand-built answers to %s", (name, build) => {
    const puzzle = largePuzzle(name);
    const [first, second] = build(puzzle);
    expect(first).not.toEqual(second);
    expect(witnessIssue(puzzle, first)).toBeUndefined();
    expect(witnessIssue(puzzle, second)).toBeUndefined();
  });

  it("rejects answers that break a clue or list the wrong variables", () => {
    const frame = largePuzzle("Blue frame, twenty by fifteen");
    const answer = uniqueAnswers["Blue frame, twenty by fifteen"]!(frame);
    const flipped = { ...answer, colors: answer.colors.map(([cell, color]) => [cell, cell === 21 ? "blue" : color] as typeof answer.colors[number]) };
    expect(witnessIssue(frame, flipped)).toBe("the answer breaks a rule or clue");
    expect(witnessIssue(frame, { ...answer, colors: answer.colors.slice(1) })).toBe("colors do not list the active cells");
    // The yellow corner contradicts the frame's forced answer.
    expect(witnessIssue(largePuzzle("Blue frame with a yellow corner"), answer)).toBe("the answer breaks a rule or clue");
  });

  // Twenty-five touching runs are left out: placing them tries too many partial lines.
  it.each([
    "Tile run of twenty-five",
    "Twenty-five runs of one tile",
    "Tiles on twenty-five by twenty-five fixed at the far corner",
    "Tiles on twenty-five by twenty-five with the far corner background",
    "One cell",
    "One cell, fixed yellow",
    "Three by two as version 14",
  ])("enumerates every answer to %s, whose lines admit few values", (name) => {
    const entry = largeCase(name);
    const answers = enumerateAnswers(decodePuzzle(entry.puzzle));
    expect(statusOf(answers)).toBe(entry.status);
    const build = uniqueAnswers[name];
    if (build !== undefined) expect(answers).toEqual([build(decodePuzzle(entry.puzzle))]);
  });
});
