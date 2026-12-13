import { describe, expect, expectTypeOf, it } from "vitest";
import {
  activeCells,
  answerModeOf,
  areasOf,
  decodeAnswer,
  decodePuzzle,
  decodeRequest,
  decodeResponse,
  formatPuzzle,
  internalEdges,
  PUZZLE_VERSION,
  PUZZLE_VERSIONS,
  regionShapeOf,
  relationsOf,
  runsOf,
} from "../src/index.ts";
import type {
  AnswerMode,
  AreaClue,
  Puzzle,
  PuzzleV1,
  PuzzleV2,
  PuzzleV3,
  PuzzleV4,
  PuzzleV5,
  PuzzleV6,
  PuzzleV7,
  PuzzleV8,
  PuzzleV9,
  PuzzleV10,
  PuzzleV14,
  RegionShape,
  RelationClue,
  RunLine,
  Runs,
} from "../src/index.ts";
import {
  enumerateAnswers,
  enumerateTilings,
  orientationsOf,
  runLengths,
  statusOf,
} from "./enumerate.ts";
import {
  accepted,
  areas,
  checkPuzzle,
  checks,
  colorPuzzle,
  expected,
  malformed,
  modes,
  puzzleFiles,
  readFixture,
  readFixtureText,
  runs,
  shapes,
} from "./fixtures.ts";

function shapeExample(name: string): PuzzleV3 {
  const entry = shapes.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No shape example named ${name}`);
  const puzzle = decodePuzzle(entry.puzzle);
  if (puzzle.version !== 3) throw new Error(`Expected version 3 for ${name}`);
  return puzzle;
}

function runsExample(name: string): PuzzleV4 {
  const entry = runs.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No runs example named ${name}`);
  const puzzle = decodePuzzle(entry.puzzle);
  if (puzzle.version !== 4) throw new Error(`Expected version 4 for ${name}`);
  return puzzle;
}

function areasExample(name: string): PuzzleV5 {
  const entry = areas.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No area example named ${name}`);
  const puzzle = decodePuzzle(entry.puzzle);
  if (puzzle.version !== 5) throw new Error(`Expected version 5 for ${name}`);
  return puzzle;
}

const LITTLE_KEY = "Little key: column C reads 1 then 3";
const LITTLE_KEY_REVERSED = "Little key reversed: column C reads 3 then 1";
const LITTLE_KEY_SPLIT = "Little key split: column C reads 2 then 2";

describe("puzzle files", () => {
  it.each(puzzleFiles)("%s decodes and round-trips byte for byte", (name) => {
    const text = readFixtureText(name);
    const puzzle = decodePuzzle(JSON.parse(text));
    expect(formatPuzzle(puzzle)).toBe(text);
    expect(decodePuzzle(JSON.parse(formatPuzzle(puzzle)))).toEqual(puzzle);
    expect(decodePuzzle(JSON.parse(JSON.stringify(puzzle)))).toEqual(puzzle);
  });

  it.each(accepted.map((entry) => [entry.name, entry.input] as const))(
    "accepts %s and preserves it through export and import",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      expect(decodePuzzle(JSON.parse(formatPuzzle(puzzle)))).toEqual(puzzle);
    },
  );

  it.each(modes.map((entry) => [entry.name, entry.puzzle] as const))(
    "decodes version 2 example %s and round-trips it through the canonical text",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      const text = formatPuzzle(puzzle);
      expect(JSON.parse(text)).toEqual(input);
      expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
      expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
    },
  );

  it.each(shapes.map((entry) => [entry.name, entry.puzzle] as const))(
    "decodes version 3 example %s and round-trips it through the canonical text",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      const text = formatPuzzle(puzzle);
      expect(JSON.parse(text)).toEqual(input);
      expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
      expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
    },
  );

  it.each(runs.map((entry) => [entry.name, entry.puzzle] as const))(
    "decodes version 4 example %s and round-trips it through the canonical text",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      const text = formatPuzzle(puzzle);
      expect(JSON.parse(text)).toEqual(input);
      expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
      expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
    },
  );

  it.each(areas.map((entry) => [entry.name, entry.puzzle] as const))(
    "decodes version 5 example %s and round-trips it through the canonical text",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      const text = formatPuzzle(puzzle);
      expect(JSON.parse(text)).toEqual(input);
      expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
      expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
    },
  );

  it("writes area clues after the relations in their original order, and only in version 5", () => {
    const reversed = areasExample("Ring, C3 is 3 then B1 is 2 then A1 is 3, listed late first");
    const text = formatPuzzle(reversed);
    expect(Object.keys(JSON.parse(text))).toEqual([
      "version",
      "title",
      "width",
      "height",
      "answerMode",
      "holes",
      "colors",
      "edges",
      "relations",
      "areas",
      "rules",
    ]);
    expect(text).toContain('\n  "relations": [],\n  "areas": [\n    [8, 3],\n    [1, 2],\n    [0, 3]\n  ],\n  "rules": {');
    expect(formatPuzzle(areasExample("Colors mode, version 5 without area clues"))).toContain(
      '\n  "areas": [],\n',
    );
    for (const entry of [...modes, ...shapes, ...runs]) {
      expect(formatPuzzle(decodePuzzle(entry.puzzle))).not.toContain("areas");
    }
    for (const name of puzzleFiles) expect(formatPuzzle(decodePuzzle(readFixture(name)))).not.toContain("areas");
  });

  it("reads the area clues of every version", () => {
    expect(areasOf(decodePuzzle(readFixture("unique.json")))).toEqual([]);
    expect(areasOf(decodePuzzle(modes[0]!.puzzle))).toEqual([]);
    expect(areasOf(shapeExample("three by two, L shape alone"))).toEqual([]);
    expect(areasOf(runsExample(LITTLE_KEY))).toEqual([]);
    expect(areasOf(areasExample("Ring, C3 is 3 then B1 is 2 then A1 is 3, listed late first"))).toEqual([
      [8, 3],
      [1, 2],
      [0, 3],
    ]);
    const everything = decodePuzzle(
      accepted.find((entry) => entry.name === "version 5 with both answer kinds, every older rule, runs and areas")!.input,
    );
    expect(regionShapeOf(everything)).not.toBeNull();
    expect(runsOf(everything)).not.toBeNull();
    expect(relationsOf(everything)).toEqual([[0, 3, "different"]]);
    expect(answerModeOf(everything)).toBe("both");
  });

  it("writes version 2 fields in a fixed place and leaves version 1 files without them", () => {
    const v2 = decodePuzzle(modes.find((entry) => entry.puzzle.answerMode === "both")!.puzzle);
    expect(Object.keys(JSON.parse(formatPuzzle(v2)))).toEqual([
      "version",
      "title",
      "width",
      "height",
      "answerMode",
      "holes",
      "colors",
      "edges",
      "relations",
      "rules",
    ]);
    expect(formatPuzzle(v2)).toContain('\n  "relations": [\n    [0, 1, "same"]\n  ],\n');

    const v1 = decodePuzzle(readFixture("unique.json"));
    expect(Object.keys(v1)).not.toContain("answerMode");
    expect(Object.keys(v1)).not.toContain("relations");
    expect(formatPuzzle(v1)).not.toMatch(/answerMode|relations/);
  });

  it("writes the region shape last among the version 3 rules and keeps older rules unchanged", () => {
    const moved = shapeExample("three by two, L template moved and turned in its grid");
    const text = formatPuzzle(moved);
    expect(Object.keys(JSON.parse(text))).toEqual([
      "version",
      "title",
      "width",
      "height",
      "answerMode",
      "holes",
      "colors",
      "edges",
      "relations",
      "rules",
    ]);
    expect(text).toContain(`
  "rules": {
    "alternate": false,
    "regionSize": null,
    "regionShape": {
      "cells": [[7, 3], [6, 3], [6, 2]],
      "transformations": "rotations"
    }
  }
}
`);
    expect(formatPuzzle(shapeExample("three by two, region size three alone"))).toContain(
      '\n  "rules": { "alternate": false, "regionSize": 3, "regionShape": null }\n}\n',
    );

    for (const entry of modes) expect(formatPuzzle(decodePuzzle(entry.puzzle))).not.toContain("regionShape");
    for (const name of puzzleFiles) expect(formatPuzzle(decodePuzzle(readFixture(name)))).not.toContain("regionShape");
  });

  it("writes run clues last among the version 4 rules, one list of lines each", () => {
    expect(formatPuzzle(runsExample(LITTLE_KEY))).toContain(`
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
`);
    expect(formatPuzzle(runsExample("Little key with column A unclued, which the other clues already empty"))).toContain(
      '"columns": [null, [1, 1], [1, 3], [1, 1], [1]]',
    );
    const shaped = formatPuzzle(runsExample("both mode, runs fix the colors and an open side picks the L partition"));
    expect(shaped).toContain(`
    "regionShape": {
      "cells": [[0, 0], [0, 1], [1, 1]],
      "transformations": "rotations"
    },
    "runs": {
      "ink": "blue",`);
    const accept = (name: string): Puzzle => decodePuzzle(accepted.find((entry) => entry.name === name)!.input);
    expect(formatPuzzle(accept("version 4 colors only without runs"))).toContain(
      '\n  "rules": { "alternate": false, "regionSize": null, "regionShape": null, "runs": null }\n}\n',
    );
    expect(formatPuzzle(accept("version 4 borders only with a shape and no runs"))).toMatch(
      /"transformations": "rotations"\n {4}\},\n {4}"runs": null\n {2}\}\n\}\n$/,
    );
    for (const entry of shapes) expect(formatPuzzle(decodePuzzle(entry.puzzle))).not.toContain("runs");
  });

  it("reads the run clues of every version", () => {
    expect(runsOf(decodePuzzle(readFixture("unique.json")))).toBeNull();
    expect(runsOf(decodePuzzle(modes[0]!.puzzle))).toBeNull();
    expect(runsOf(shapeExample("three by two, L shape alone"))).toBeNull();
    expect(runsOf(decodePuzzle(accepted.find((entry) => entry.name === "version 4 colors only without runs")!.input))).toBeNull();
    expect(runsOf(runsExample(LITTLE_KEY))).toEqual({
      ink: "blue",
      rows: [[2], [1, 1], [2], [1], [2]],
      columns: [[], [1, 1], [1, 3], [1, 1], [1]],
    });
    expect(regionShapeOf(runsExample("both mode, open top row conflicts with the L shape"))).toEqual({
      cells: [
        [0, 0],
        [0, 1],
        [1, 1],
      ],
      transformations: "rotations",
    });
    expect(regionShapeOf(runsExample(LITTLE_KEY))).toBeNull();
  });

  it("reads the region shape of every version", () => {
    expect(regionShapeOf(decodePuzzle(readFixture("unique.json")))).toBeNull();
    expect(regionShapeOf(decodePuzzle(modes[0]!.puzzle))).toBeNull();
    expect(regionShapeOf(shapeExample("three by two, region size three alone"))).toBeNull();
    expect(regionShapeOf(shapeExample("three by two, L shape alone"))).toEqual({
      cells: [
        [0, 0],
        [0, 1],
        [1, 1],
      ],
      transformations: "rotations",
    });
  });

  it("uses the last supported version for new puzzles", () => {
    expect(PUZZLE_VERSIONS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14]);
    expect(PUZZLE_VERSION).toBe(14);
  });

  it("reads a version 1 puzzle as asking for both kinds of answer, without relations", () => {
    const v1 = decodePuzzle(readFixture("unique.json"));
    expect(answerModeOf(v1)).toBe("both");
    expect(relationsOf(v1)).toEqual([]);
    const colors = decodePuzzle(modes[0]!.puzzle);
    expect(answerModeOf(colors)).toBe("colors");
    expect(relationsOf(colors)).toEqual([
      [0, 1, "same"],
      [1, 2, "different"],
    ]);
  });

  it("returns a copy that does not share arrays with the input", () => {
    const input = readFixture<{ colors: unknown[][] }>("unique.json");
    const puzzle = decodePuzzle(input);
    puzzle.colors[0]![1] = "yellow";
    puzzle.edges.push([1, 2, "border"]);
    expect(input.colors[0]![1]).toBe("blue");
    expect(decodePuzzle(input).edges).toHaveLength(2);

    const shaped = shapeExample("three by two, L shape alone");
    const copy = regionShapeOf(decodePuzzle(shaped));
    expect(copy).not.toBe(shaped.rules.regionShape);
    expect(copy!.cells[0]).not.toBe(shaped.rules.regionShape!.cells[0]);

    const clued = runsExample(LITTLE_KEY);
    const runsCopy = runsOf(decodePuzzle(clued))!;
    expect(runsCopy).not.toBe(clued.rules.runs);
    expect(runsCopy.rows).not.toBe(clued.rules.runs!.rows);
    expect(runsCopy.rows[0]).not.toBe(clued.rules.runs!.rows[0]);
    expect(runsCopy.columns[0]).not.toBe(clued.rules.runs!.columns[0]);

    const marked = areasExample("Row of four, A1 is 1 and D1 is 3");
    const areasCopy = areasOf(decodePuzzle(marked));
    expect(areasCopy).not.toBe(marked.areas);
    expect(areasCopy[0]).not.toBe(marked.areas[0]);
  });
});

describe("malformed puzzles", () => {
  it.each(malformed.map((entry) => [entry.name, entry.input] as const))(
    "rejects %s with a readable error",
    (_name, input) => {
      expect(() => decodePuzzle(input)).toThrow(Error);
      try {
        decodePuzzle(input);
      } catch (error) {
        expect((error as Error).message).toMatch(/^(Invalid puzzle:\n|Unsupported puzzle version)/);
        expect((error as Error).message).not.toContain("[object Object]");
      }
    },
  );

  const messageFor = (name: string): string => {
    const entry = malformed.find((candidate) => candidate.name === name);
    if (!entry) throw new Error(`No malformed case named ${name}`);
    try {
      decodePuzzle(entry.input);
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error(`${name} decoded`);
  };

  it("names the unsupported version and the supported ones", () => {
    expect(messageFor("unsupported version")).toBe(
      "Unsupported puzzle version 99: this version of Logic Grids reads puzzle versions 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 and 14",
    );
    expect(messageFor("version 4 written as a string")).toMatch(/^Unsupported puzzle version "4"/);
    expect(messageFor("version 2 written as a string")).toMatch(/^Unsupported puzzle version "2"/);
    expect(messageFor("version 3 written as a string")).toMatch(/^Unsupported puzzle version "3"/);
    expect(messageFor("version 5 written as a string")).toMatch(/^Unsupported puzzle version "5"/);
  });

  it("requires area clues in version 5 only", () => {
    expect(messageFor("version 5 without areas")).toContain("- areas: Missing key");
    expect(messageFor("version 5 without runs")).toContain("- rules.runs: Missing key");
    for (const name of ["version 4 with areas", "version 3 with areas", "version 2 with areas", "version 1 with areas"]) {
      expect(messageFor(name)).toContain("- areas: Expected no excess property");
    }
    for (const name of ["colors mode with an area clue", "colors mode with alternation and an area clue"]) {
      expect(messageFor(name)).toContain("- areas: A colors-only puzzle has no regions, so it cannot have area clues");
    }
  });

  it("locates area clue problems", () => {
    for (const name of ["areas as an object", "areas null"]) expect(messageFor(name)).toContain("- areas: Expected array");
    expect(messageFor("area clue as a bare number")).toContain("- areas[0]: Expected array");
    expect(messageFor("area clue without a size")).toContain("- areas[0][1]: Missing key");
    expect(messageFor("area clue with a third entry")).toContain("- areas[0][2]: Expected no excess property");
    for (const name of ["area size of zero", "area size of 65", "negative area size"]) {
      expect(messageFor(name)).toContain("- areas[0][1]: Expected an integer from 1 to 64");
    }
    expect(messageFor("fractional area size")).toContain("- areas[0][1]: Expected an integer");
    expect(messageFor("area size as a string")).toContain("- areas[0][1]: Expected number");
    expect(messageFor("area size null")).toContain("- areas[0][1]: Expected number");
    expect(messageFor("negative area cell")).toContain("- areas[0][0]: Expected a cell ID");
    expect(messageFor("area clue outside the board")).toContain("- areas[0][0]: Cell 2 is outside the board (0 to 1)");
    expect(messageFor("area clue on a hole")).toContain("- areas[0][0]: Cell 1 is a hole");
    expect(messageFor("one cell given two area clues")).toContain("- areas[2][0]: Cell 0 has more than one area clue");
    expect(messageFor("one cell given the same area clue twice")).toContain(
      "- areas[1][0]: Cell 1 has more than one area clue",
    );
  });

  it("requires the region shape in version 3 only", () => {
    expect(messageFor("version 3 without a region shape")).toContain("- rules.regionShape: Missing key");
    expect(messageFor("version 2 with a region shape")).toContain(
      "- rules.regionShape: Expected no excess property",
    );
    expect(messageFor("version 1 with a region shape")).toContain(
      "- rules.regionShape: Expected no excess property",
    );
    expect(messageFor("version 3 without an answer mode")).toContain("- answerMode: Missing key");
    expect(messageFor("unknown version 3 rule")).toContain("- rules.regionCount: Expected no excess property");
    expect(messageFor("colors mode with a region shape")).toContain(
      "- rules.regionShape: A colors-only puzzle has no regions, so its region shape must be null",
    );
  });

  it("requires run clues in version 4 only", () => {
    expect(messageFor("version 4 without runs")).toContain("- rules.runs: Missing key");
    expect(messageFor("version 4 without a region shape")).toContain("- rules.regionShape: Missing key");
    expect(messageFor("version 4 without relations")).toContain("- relations: Missing key");
    for (const name of ["version 3 with runs", "version 2 with runs", "version 1 with runs"]) {
      expect(messageFor(name)).toContain("- rules.runs: Expected no excess property");
    }
    expect(messageFor("unknown version 4 rule")).toContain("- rules.lines: Expected no excess property");
    expect(messageFor("borders mode with runs")).toContain(
      "- rules.runs: A borders-only puzzle has no color answers, so its runs must be null",
    );
  });

  it("locates run clue problems", () => {
    expect(messageFor("runs as a string")).toContain("- rules.runs: Expected object | null");
    expect(messageFor("runs as a list of row clues")).toContain("- rules.runs: Expected object | null");
    expect(messageFor("runs without an ink")).toContain("- rules.runs.ink: Missing key");
    for (const name of ["unknown ink", "ink null"]) {
      expect(messageFor(name)).toContain('- rules.runs.ink: Expected "blue" | "yellow"');
    }
    expect(messageFor("runs without columns")).toContain("- rules.runs.columns: Missing key");
    expect(messageFor("row clues null")).toContain("- rules.runs.rows: Expected array");
    expect(messageFor("runs with an unknown field")).toContain("- rules.runs.diagonals: Expected no excess property");
    expect(messageFor("fewer row clues than rows")).toContain(
      "- rules.runs.rows: Expected 1 row clue, one per row, but found 0",
    );
    expect(messageFor("more column clues than columns")).toContain(
      "- rules.runs.columns: Expected 2 column clues, one per column, but found 3",
    );
    for (const name of ["run of zero", "run of nine", "negative run"]) {
      expect(messageFor(name)).toContain("- rules.runs.rows[0][0]: Expected a run length from 1 to 8");
    }
    expect(messageFor("fractional run")).toContain("- rules.runs.rows[0][0]: Expected an integer");
    expect(messageFor("run as a string")).toContain("- rules.runs.rows[0][0]: Expected number");
    expect(messageFor("nine runs in one line")).toContain("- rules.runs.rows[0]: Expected at most 8 runs in one line");
    expect(messageFor("line clue as a bare number")).toContain("- rules.runs.rows[0]: Expected array | null");
    expect(messageFor("line clue as an object")).toContain("- rules.runs.columns[0]: Expected array | null");
  });

  it("locates region shape problems", () => {
    expect(messageFor("region shape as a string")).toContain("- rules.regionShape: Expected object | null");
    expect(messageFor("region shape with no cells")).toContain(
      "- rules.regionShape.cells: A region shape needs at least one cell",
    );
    expect(messageFor("region shape without transformations")).toContain(
      "- rules.regionShape.transformations: Missing key",
    );
    expect(messageFor("region shape allowing reflections")).toContain(
      '- rules.regionShape.transformations: Expected "rotations", the only supported transformation',
    );
    expect(messageFor("region shape with an unknown field")).toContain(
      "- rules.regionShape.size: Expected no excess property",
    );
    expect(messageFor("shape cell listed twice")).toContain(
      "- rules.regionShape.cells[2]: Shape cell [0, 0] is listed more than once",
    );
    expect(messageFor("shape of 65 cells")).toContain("- rules.regionShape.cells[64]: Shape cell [0, 0]");
    expect(messageFor("shape cell outside the template")).toContain(
      "- rules.regionShape.cells[1][0]: Expected an integer from 0 to 7",
    );
    expect(messageFor("negative shape coordinate")).toContain("- rules.regionShape.cells[0][1]:");
    for (const name of [
      "shape cells touching only at a corner",
      "shape cells joined only across a template row end",
      "shape in two separate pieces",
    ]) {
      expect(messageFor(name)).toContain(
        "- rules.regionShape.cells: The shape's cells must all connect through shared sides",
      );
    }
  });

  it("refuses version 2 fields in a version 1 file and requires them in a version 2 file", () => {
    expect(messageFor("version 1 with an answer mode")).toContain(
      "- answerMode: Expected no excess property",
    );
    expect(messageFor("version 1 with relations")).toContain("- relations: Expected no excess property");
    expect(messageFor("version 2 without an answer mode")).toContain("- answerMode: Missing key");
    expect(messageFor("version 2 without relations")).toContain("- relations: Missing key");
    expect(messageFor("unknown answer mode")).toContain("- answerMode:");
  });

  it("checks relation clues like edge clues", () => {
    expect(messageFor("relation with the higher ID first")).toContain(
      "- relations[0]: Relation 1-0 must list the lower cell ID first, as 0-1",
    );
    expect(messageFor("one side given two relations")).toContain(
      "- relations[1]: Relation 0-1 has more than one clue",
    );
    expect(messageFor("relation between diagonal cells")).toContain("Cells 0 and 3 do not share a side");
    expect(messageFor("relation touching a hole")).toContain("- relations[0]: Cell 1 is a hole");
    expect(messageFor("unknown relation")).toContain("- relations[0][2]:");
  });

  it("refuses clues and rules for answers the mode disables", () => {
    expect(messageFor("colors mode with an edge clue")).toContain(
      "- edges: A colors-only puzzle has no edge answers",
    );
    expect(messageFor("colors mode with a region size")).toContain("- rules.regionSize: A colors-only");
    expect(messageFor("borders mode with a color clue")).toContain("- colors: A borders-only");
    expect(messageFor("borders mode with a relation")).toContain("- relations: A borders-only");
    expect(messageFor("borders mode with alternation")).toContain("- rules.alternate: A borders-only");
  });

  it("refuses two clues for one edge, whichever direction they are written in", () => {
    expect(messageFor("one edge given twice with different states")).toContain(
      "Edge 0-1 has more than one clue",
    );
    expect(messageFor("one edge given twice in both directions")).toContain(
      "must list the lower cell ID first",
    );
  });

  it("locates reference problems", () => {
    expect(messageFor("color clue on a hole")).toContain("- colors[0][0]: Cell 1 is a hole");
    expect(messageFor("edge wrapping around a row end")).toContain("Cells 1 and 2 do not share a side");
    expect(messageFor("hole outside the board")).toContain("Cell 2 is outside the board (0 to 1)");
    expect(messageFor("every cell a hole")).toContain("at least one cell must remain");
  });

  it("names unknown fields", () => {
    expect(messageFor("unknown top-level field")).toContain("- solution: Expected no excess property");
    expect(messageFor("unknown rule")).toContain("- rules.diagonal:");
  });
});

describe("region shape examples", () => {
  it("cover version 3 in every answer mode", () => {
    expect(shapes.every((entry) => entry.puzzle.version === 3)).toBe(true);
    expect(new Set(shapes.map((entry) => entry.puzzle.answerMode))).toEqual(
      new Set(["colors", "borders", "both"]),
    );
  });

  it.each(shapes.map((entry) => [entry.name, entry] as const))(
    "%s has the expected status by independent enumeration",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      const answers = enumerateAnswers(puzzle);
      expect(statusOf(answers)).toBe(entry.status);
      if (answerModeOf(puzzle) === "borders") {
        // A second method, tiling with placed regions, finds exactly the same answers.
        const key = (list: typeof answers): string[] => list.map((answer) => JSON.stringify(answer)).sort();
        const tilings = enumerateTilings(puzzle);
        expect(key(tilings)).toEqual(key(answers));
        expect(new Set(key(tilings)).size).toBe(tilings.length);
      }
    },
  );

  /** The regions of a borders answer as sorted cell lists, sorted by their first cell. */
  const regionsOf = (puzzle: Puzzle, edges: ReadonlyArray<readonly [number, number, string]>): number[][] => {
    const parent = new Map(activeCells(puzzle).map((cell) => [cell, cell]));
    const find = (cell: number): number => (parent.get(cell) === cell ? cell : find(parent.get(cell)!));
    for (const [a, b, state] of edges) if (state === "open") parent.set(find(a), find(b));
    const groups = new Map<number, number[]>();
    for (const cell of parent.keys()) groups.set(find(cell), [...(groups.get(find(cell)) ?? []), cell]);
    return [...groups.values()].sort((a, b) => a[0]! - b[0]!);
  };

  it("count the three by two partitions into threes and into Ls", () => {
    const threes = shapeExample("three by two, region size three alone");
    expect(internalEdges(threes)).toHaveLength(7);
    expect(enumerateAnswers(threes).map((answer) => regionsOf(threes, answer.edges))).toEqual(
      expect.arrayContaining([
        [
          [0, 1, 2],
          [3, 4, 5],
        ],
        [
          [0, 1, 3],
          [2, 4, 5],
        ],
        [
          [0, 3, 4],
          [1, 2, 5],
        ],
      ]),
    );
    expect(enumerateAnswers(threes)).toHaveLength(3);
    expect(enumerateAnswers(shapeExample("three by two, L shape alone"))).toHaveLength(2);
    const opened = shapeExample("three by two, L shape with the side between cells 0 and 1 open");
    expect(enumerateAnswers(opened).map((answer) => regionsOf(opened, answer.edges))).toEqual([
      [
        [0, 1, 3],
        [2, 4, 5],
      ],
    ]);
  });

  it("find the single L tiling among seven partitions of the notched board", () => {
    const size = shapeExample("four by four without the top left quarter, region size three alone");
    const shaped = shapeExample("four by four without the top left quarter, L shape alone");
    expect(internalEdges(size)).toHaveLength(16);
    const partitions = enumerateAnswers(size);
    expect(partitions).toHaveLength(7);
    const shapedAnswers = enumerateAnswers(shaped);
    expect(shapedAnswers).toHaveLength(1);
    const [only] = shapedAnswers;
    expect(regionsOf(shaped, only!.edges)).toEqual([
      [2, 3, 7],
      [6, 9, 10],
      [8, 12, 13],
      [11, 14, 15],
    ]);
    // Filtering only the first two size-only answers can miss the sole tiling of Ls.
    const straight = (region: number[]): boolean =>
      new Set(region.map((cell) => cell % 4)).size === 1 ||
      new Set(region.map((cell) => Math.floor(cell / 4))).size === 1;
    const others = partitions.filter((answer) => JSON.stringify(answer) !== JSON.stringify(only));
    expect(others).toHaveLength(6);
    for (const answer of others) expect(regionsOf(size, answer.edges).some(straight)).toBe(true);
  });

  it("allow quarter turns and moves of a template but never reflections", () => {
    const zigzag: RegionShape = {
      cells: [
        [0, 0],
        [1, 0],
        [1, 1],
        [2, 1],
      ],
      transformations: "rotations",
    };
    const turned = shapeExample("zigzag board, zigzag template a quarter turn away").rules.regionShape!;
    const mirrored = shapeExample("zigzag board, mirrored zigzag template").rules.regionShape!;
    expect(orientationsOf(turned)).toEqual(orientationsOf(zigzag));
    expect(orientationsOf(mirrored)).not.toEqual(orientationsOf(zigzag));
    expect(orientationsOf(zigzag).size).toBe(2);
    expect(statusOf(enumerateAnswers(shapeExample("zigzag board, zigzag template a quarter turn away")))).toBe("unique");
    expect(statusOf(enumerateAnswers(shapeExample("zigzag board, mirrored zigzag template")))).toBe("none");
  });

  it("count each partition once for symmetric templates", () => {
    expect(enumerateAnswers(shapeExample("four by two, square template"))).toHaveLength(1);
    expect(enumerateAnswers(shapeExample("two by two, upright domino template"))).toHaveLength(2);
    expect(enumerateAnswers(shapeExample("three by three, straight three template"))).toHaveLength(2);
    expect(enumerateAnswers(shapeExample("two by two, single cell template"))).toHaveLength(1);
  });
});

describe("run clue examples", () => {
  it("cover version 4 colors and both modes", () => {
    expect(runs.every((entry) => entry.puzzle.version === 4)).toBe(true);
    expect(new Set(runs.map((entry) => entry.puzzle.answerMode))).toEqual(new Set(["colors", "both"]));
    expect(new Set(runs.map((entry) => entry.status))).toEqual(new Set(["none", "unique", "multiple"]));
  });

  /** The number of answer variables, to decide whether trying every assignment is affordable. */
  const variables = (puzzle: Puzzle): number =>
    (answerModeOf(puzzle) === "borders" ? 0 : activeCells(puzzle).length) +
    (answerModeOf(puzzle) === "colors" ? 0 : internalEdges(puzzle).length);
  const keys = (answers: ReturnType<typeof enumerateAnswers>): string[] =>
    answers.map((answer) => JSON.stringify(answer)).sort();

  it.each(runs.map((entry) => [entry.name, entry] as const))(
    "%s has the expected status by independent enumeration",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      const answers = enumerateAnswers(puzzle);
      expect(statusOf(answers)).toBe(entry.status);
      // Limiting the candidates by column clues instead of row clues finds the same answers. Without
      // column clues that would mean trying every coloring.
      if (runsOf(puzzle)!.columns.some((clue) => clue !== null)) {
        expect(keys(enumerateAnswers(puzzle, "columns"))).toEqual(keys(answers));
      }
      // So does trying every coloring, where that is affordable.
      if (variables(puzzle) <= 16) expect(keys(enumerateAnswers(puzzle, "all"))).toEqual(keys(answers));
      for (const answer of answers) {
        if (answerModeOf(puzzle) === "colors") expect(answer.edges).toEqual([]);
        expect(answer.colors.map(([cell]) => cell)).toEqual(activeCells(puzzle));
      }
    },
  );

  /** A board drawn as text, `#` for ink and `.` for background, one string per row. */
  const picture = (puzzle: PuzzleV4, answer: { colors: ReadonlyArray<readonly [number, string]> }): string[] => {
    const color = new Map(answer.colors);
    const ink = puzzle.rules.runs!.ink;
    return Array.from({ length: puzzle.height }, (_, row) =>
      Array.from({ length: puzzle.width }, (_, column) => {
        const value = color.get(row * puzzle.width + column);
        return value === undefined ? " " : value === ink ? "#" : ".";
      }).join(""),
    );
  };

  it("give the issue's three column C clues one, two and no answers", () => {
    const key = runsExample(LITTLE_KEY);
    expect(enumerateAnswers(key).map((answer) => picture(key, answer))).toEqual([
      ["..##.", ".#..#", "..##.", "..#..", ".##.."],
    ]);
    const reversed = runsExample(LITTLE_KEY_REVERSED);
    expect(enumerateAnswers(reversed).map((answer) => picture(reversed, answer)).sort()).toEqual([
      [".##..", "..#.#", "..##.", ".#...", "..##."],
      ["..##.", "..#.#", ".##..", "...#.", ".##.."],
    ]);
    expect(enumerateAnswers(runsExample(LITTLE_KEY_SPLIT))).toEqual([]);

    // The three differ only in column C, and all three clue the same total ink.
    const total = (clues: readonly RunLine[]): number => clues.flat().reduce<number>((sum, run) => sum + (run ?? 0), 0);
    const triple = [key, reversed, runsExample(LITTLE_KEY_SPLIT)];
    for (const puzzle of triple) {
      const { rows, columns } = puzzle.rules.runs!;
      expect(total(rows)).toBe(9);
      expect(total(columns)).toBe(9);
      expect({ ...puzzle, title: "", rules: { ...puzzle.rules, runs: { ...puzzle.rules.runs!, columns: [] } } }).toEqual({
        ...key,
        title: "",
        rules: { ...key.rules, runs: { ...key.rules.runs!, columns: [] } },
      });
    }
    expect(triple.map((puzzle) => puzzle.title)).toEqual(["Little key", "Little key reversed", "Little key split"]);
    expect(triple.map((puzzle) => puzzle.rules.runs!.columns[2])).toEqual([
      [1, 3],
      [3, 1],
      [2, 2],
    ]);
  });

  it("allow 4 × 6 × 4 × 5 × 4 = 1,920 boards from the Little key rows alone", () => {
    const rowsOnly = runsExample("Little key rows without column clues");
    expect(rowsOnly.rules.runs!.rows).toEqual(runsExample(LITTLE_KEY).rules.runs!.rows);
    expect(enumerateAnswers(rowsOnly)).toHaveLength(1920);
  });

  it("contradict ink in A1 through the empty column A while row 1 can still be completed", () => {
    const key = runsExample(LITTLE_KEY);
    const { ink, rows } = key.rules.runs!;
    const [answer] = enumerateAnswers(key);
    const inked = new Map(answer!.colors);
    inked.set(0, ink);
    expect(runLengths([0, 5, 10, 15, 20], inked, ink)).toEqual([1]);
    // The top row, whose clue is 2, still has a completion with A1 inked: ink in A1 and B1.
    expect(runLengths([0, 1, 2, 3, 4], new Map([[0, ink], [1, ink]]), ink)).toEqual(rows[0]);
    expect(enumerateAnswers(runsExample("Little key with ink given in A1, which its empty column forbids"))).toEqual([]);
  });

  it("read stretches broken by holes and reversed ink", () => {
    const line = [0, 1, 2, 3];
    const colors = new Map<number, "blue" | "yellow">([
      [0, "blue"],
      [2, "blue"],
      [3, "blue"],
    ]);
    expect(runLengths(line, colors, "blue")).toEqual([1, 2]);
    expect(runLengths(line, colors, "yellow")).toEqual([]);
    expect(runLengths(line, new Map(), "blue")).toEqual([]);
    const yellow = runsExample("Little key with yellow ink");
    expect(enumerateAnswers(yellow).map((answer) => picture(yellow, answer))).toEqual(
      enumerateAnswers(runsExample(LITTLE_KEY)).map((answer) => picture(runsExample(LITTLE_KEY), answer)),
    );
  });

  it("count each coloring with each allowed partition in both mode", () => {
    expect(enumerateAnswers(runsExample("both mode, runs fix the colors and region size three gives three partitions"))).toHaveLength(3);
    const choose = enumerateAnswers(runsExample("both mode, two colorings with the one L partition count as two answers"));
    expect(choose).toHaveLength(2);
    expect(new Set(choose.map((answer) => JSON.stringify(answer.edges))).size).toBe(1);
  });
});

describe("area clue examples", () => {
  it("cover version 5 in borders and both modes with each status, and colors mode without areas", () => {
    expect(areas.every((entry) => entry.puzzle.version === 5)).toBe(true);
    expect(new Set(areas.map((entry) => entry.puzzle.answerMode))).toEqual(new Set(["colors", "borders", "both"]));
    expect(new Set(areas.map((entry) => entry.status))).toEqual(new Set(["none", "unique", "multiple"]));
    for (const entry of areas) {
      if (entry.puzzle.answerMode === "colors") expect(areasOf(entry.puzzle)).toEqual([]);
    }
  });

  it.each(areas.map((entry) => [entry.name, entry] as const))(
    "%s has the expected status by independent enumeration",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      const answers = enumerateAnswers(puzzle);
      expect(statusOf(answers)).toBe(entry.status);
      if (answerModeOf(puzzle) === "borders") {
        // Tiling with regions and then reading each clue's region finds exactly the same answers.
        const key = (list: typeof answers): string[] => list.map((answer) => JSON.stringify(answer)).sort();
        expect(key(enumerateTilings(puzzle))).toEqual(key(answers));
      }
    },
  );

  /** The regions of an answer as sorted cell lists, sorted by their first cell. */
  const regionsOf = (puzzle: Puzzle, edges: ReadonlyArray<readonly [number, number, string]>): number[][] => {
    const parent = new Map(activeCells(puzzle).map((cell) => [cell, cell]));
    const find = (cell: number): number => (parent.get(cell) === cell ? cell : find(parent.get(cell)!));
    for (const [a, b, state] of edges) if (state === "open") parent.set(find(a), find(b));
    const groups = new Map<number, number[]>();
    for (const cell of parent.keys()) groups.set(find(cell), [...(groups.get(find(cell)) ?? []), cell]);
    return [...groups.values()].map((group) => group.sort((a, b) => a - b)).sort((a, b) => a[0]! - b[0]!);
  };
  const partitions = (name: string): number[][][] => {
    const puzzle = areasExample(name);
    return enumerateAnswers(puzzle).map((answer) => regionsOf(puzzle, answer.edges));
  };

  it("split the row of four as A1 and B1 to D1, wherever the 3 is, unless A1-B1 is open", () => {
    const want = [[[0], [1, 2, 3]]];
    expect(partitions("Row of four, A1 is 1 and D1 is 3")).toEqual(want);
    expect(partitions("Row of four, A1 is 1 and the 3 moved to B1")).toEqual(want);
    expect(partitions("Row of four, A1 is 1 and D1 is 3 with A1-B1 forced open")).toEqual([]);
    // Without the numbers the row has eight partitions.
    const bare = { ...areasExample("Row of four, A1 is 1 and D1 is 3"), areas: [] };
    expect(enumerateAnswers(bare)).toHaveLength(8);
  });

  it("count the issue's ring partitions as each number at C3 changes", () => {
    const counts = Object.fromEntries(
      [
        "Ring of eight around a hole without numbers",
        "Ring, A1 is 3 and B1 is 2",
        "Ring, A1 is 3, B1 is 2 and C3 is 3",
        "Ring, A1 is 3, B1 is 2 and C3 is 2",
        "Ring, A1 is 3, B1 is 2 and C3 is 4",
        "Ring, A1 is 3, B1 is 2, C3 is 3 and A2 repeats 3",
        "Ring, A1 is 3, B1 is 2, C3 is 3 and A2 is 2",
        "Ring, C3 is 3 then B1 is 2 then A1 is 3, listed late first",
      ].map((name) => [name, enumerateAnswers(areasExample(name)).length]),
    );
    expect(Object.values(counts)).toEqual([248, 4, 1, 2, 0, 1, 0, 1]);

    // 2^8 side assignments, less the eight with exactly one border, which the ring bypasses.
    const ring = areasExample("Ring of eight around a hole without numbers");
    expect(internalEdges(ring)).toHaveLength(8);
    expect(2 ** 8 - 8).toBe(248);

    const unique = [
      [0, 3, 6],
      [1, 2],
      [5, 7, 8],
    ];
    for (const name of [
      "Ring, A1 is 3, B1 is 2 and C3 is 3",
      "Ring, C3 is 3 then B1 is 2 then A1 is 3, listed late first",
      "Ring, A1 is 3, B1 is 2, C3 is 3 and A2 repeats 3",
    ]) {
      expect(partitions(name)).toEqual([unique]);
    }
    expect(partitions("Ring, A1 is 3 and B1 is 2")).toContainEqual(unique);
  });

  it("resolve a late anchor from the region that reaches it", () => {
    expect(partitions("Row of four, late anchor: only D1 is 4")).toEqual([[[0, 1, 2, 3]]]);
    expect(partitions("Row of four, late anchor D1 is 4 with B1-C1 forced to a border")).toEqual([]);
    expect(partitions("Ring, late anchor: only C3 is 7")).toHaveLength(7);
    expect(partitions("Ring, B1 is 1 and late anchor C3 is 7")).toEqual([
      [[0, 2, 3, 5, 6, 7, 8], [1]],
    ]);
  });

  it("leave other regions free and count only active cells", () => {
    expect(partitions("Row of four, A1 is 2 and C1 is 1 leave D1 in an unmarked region")).toEqual([
      [[0, 1], [2], [3]],
    ]);
    expect(partitions("Ring, A1 is 8 counts every active cell")).toEqual([[[0, 1, 2, 3, 5, 6, 7, 8]]]);
    expect(partitions("Ring, A1 is 9 would need the hole, which contributes nothing")).toEqual([]);
    expect(partitions("Row of three with a hole in B1, A1 is 1 and C1 is 1")).toEqual([[[0], [2]]]);
    expect(partitions("Row of three with a hole in B1, A1 cannot reach 2 across it")).toEqual([]);
    expect(partitions("Row of four, A1 is 64, too large for the board")).toEqual([]);
  });

  it("combine with region size and shape rules", () => {
    expect(partitions("Row of four, region size 2 agrees with D1 is 2")).toEqual([[[0, 1], [2, 3]]]);
    expect(partitions("Row of four, region size 2 conflicts with A1 is 1")).toEqual([]);
    expect(partitions("Row of four, a domino shape conflicts with A1 is 3")).toEqual([]);
    expect(partitions("Three by two, L shape with A1 is 3")).toHaveLength(2);
    expect(partitions("Three by two, L shape with A1 is 3 and A1-B1 open")).toEqual([
      [
        [0, 1, 3],
        [2, 4, 5],
      ],
    ]);
  });

  it("combine with fixed colors, relations, alternation and runs in both mode", () => {
    const twins = areasExample("Both mode, row of four all blue, A1 is 2 and C1 is 2: equal adjacent regions of one color");
    const [same] = enumerateAnswers(twins);
    expect(regionsOf(twins, same!.edges)).toEqual([
      [0, 1],
      [2, 3],
    ]);
    expect(enumerateAnswers(areasExample("Both mode, row of three, fixed color and area on A1 with alternation"))).toEqual([
      {
        colors: [
          [0, "blue"],
          [1, "yellow"],
          [2, "blue"],
        ],
        edges: [
          [0, 1, "open"],
          [1, 2, "border"],
        ],
      },
    ]);
    // A relation leaves B1's color free: two colorings with the same partition.
    const related = enumerateAnswers(areasExample("Both mode, row of three, fixed color and area on A1 with a relation"));
    expect(related).toHaveLength(2);
    expect(new Set(related.map((answer) => JSON.stringify(answer.edges))).size).toBe(1);
    // The areas fix the borders and the run clue leaves three colorings; the fixed color picks one.
    expect(enumerateAnswers(areasExample("Both mode, runs and areas without a fixed color"))).toHaveLength(3);
    expect(enumerateAnswers(areasExample("Both mode, runs, a fixed color and areas need colors and borders"))).toEqual([
      {
        colors: [
          [0, "blue"],
          [1, "blue"],
          [2, "yellow"],
          [3, "yellow"],
        ],
        edges: [
          [0, 1, "border"],
          [1, 2, "open"],
          [2, 3, "open"],
        ],
      },
    ]);
    const alternating = areasExample("Both mode, ring with alternation, A1 is 3, B1 is 2 and C3 is 3");
    const [ringAnswer] = enumerateAnswers(alternating);
    expect(enumerateAnswers(alternating)).toHaveLength(1);
    expect(regionsOf(alternating, ringAnswer!.edges)).toEqual([
      [0, 3, 6],
      [1, 2],
      [5, 7, 8],
    ]);
  });
});

describe("answer mode examples", () => {
  it("cover every answer mode", () => {
    expect(new Set(modes.map((entry) => entry.puzzle.answerMode))).toEqual(
      new Set(["colors", "borders", "both"]),
    );
  });

  it.each(modes.map((entry) => [entry.name, entry] as const))(
    "%s has the expected status by independent enumeration",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      const answers = enumerateAnswers(puzzle);
      expect(statusOf(answers)).toBe(entry.status);
      for (const answer of answers) {
        if (answerModeOf(puzzle) === "colors") expect(answer.edges).toEqual([]);
        if (answerModeOf(puzzle) === "borders") expect(answer.colors).toEqual([]);
      }
    },
  );

  it("agree with the version 1 expectations when enumerated", () => {
    for (const name of puzzleFiles) {
      const answers = enumerateAnswers(decodePuzzle(readFixture(name)));
      expect(statusOf(answers)).toBe(expected[name].status);
      expect(answers).toEqual(expect.arrayContaining(expected[name].solutions));
    }
  });

  const verdictCases = checks.filter(
    (entry) => typeof entry.puzzle !== "string" && entry.puzzle.version !== 1 && entry.status !== "error",
  );
  /** Every answer of each distinct puzzle, enumerated once. */
  const answersByPuzzle = new Map<string, Set<string>>();

  it("include version 3 to 7 check answers", () => {
    expect(verdictCases.some((entry) => (entry.puzzle as Puzzle).version === 7)).toBe(true);
    expect(verdictCases.some((entry) => (entry.puzzle as Puzzle).version === 6)).toBe(true);
    expect(verdictCases.some((entry) => (entry.puzzle as Puzzle).version === 3)).toBe(true);
    expect(verdictCases.some((entry) => (entry.puzzle as Puzzle).version === 4)).toBe(true);
    expect(verdictCases.some((entry) => (entry.puzzle as Puzzle).version === 5)).toBe(true);
  });

  it.each(verdictCases.map((entry) => [entry.name, entry] as const))(
    "give the version 2 or later check answer %s the expected verdict",
    (_name, entry) => {
      const key = JSON.stringify(entry.puzzle);
      let answers = answersByPuzzle.get(key);
      if (answers === undefined) {
        answers = new Set(enumerateAnswers(decodePuzzle(entry.puzzle)).map((answer) => JSON.stringify(answer)));
        answersByPuzzle.set(key, answers);
      }
      expect(answers.has(JSON.stringify(entry.answer))).toBe(entry.status === "valid");
    },
  );

  it("include the worked examples from the format issue", () => {
    const byName = (name: string): Puzzle => decodePuzzle(modes.find((entry) => entry.name === name)!.puzzle);
    expect(enumerateAnswers(byName("three in a row, left cell blue, same then different"))).toEqual([
      { colors: [[0, "blue"], [1, "blue"], [2, "yellow"]], edges: [] },
    ]);
    expect(enumerateAnswers(byName("two by two divided into pairs with the top side open"))).toEqual([
      {
        colors: [],
        edges: [
          [0, 1, "open"],
          [0, 2, "border"],
          [1, 3, "border"],
          [2, 3, "open"],
        ],
      },
    ]);
    const free = enumerateAnswers(byName("two cells, left blue, same relation without a fixed border"));
    expect(free.map((answer) => answer.edges)).toEqual([[[0, 1, "open"]], [[0, 1, "border"]]]);
    expect(free.map((answer) => answer.colors)).toEqual([
      [[0, "blue"], [1, "blue"]],
      [[0, "blue"], [1, "blue"]],
    ]);
  });
});

describe("types", () => {
  it("distinguish the versions by their version field", () => {
    expectTypeOf<Puzzle>().toEqualTypeOf<
      PuzzleV1 | PuzzleV2 | PuzzleV3 | PuzzleV4 | PuzzleV5 | PuzzleV6 | PuzzleV7 | PuzzleV8 | PuzzleV9 | PuzzleV10 | PuzzleV14
    >();
    expectTypeOf<AreaClue>().toEqualTypeOf<[cell: number, size: number]>();
    expectTypeOf<PuzzleV5["areas"]>().toEqualTypeOf<AreaClue[]>();
    expectTypeOf<PuzzleV5["rules"]>().toEqualTypeOf<PuzzleV4["rules"]>();
    expectTypeOf<PuzzleV4["areas"]>().toEqualTypeOf<undefined>();
    expectTypeOf<PuzzleV1["areas"]>().toEqualTypeOf<undefined>();
    expectTypeOf(areasOf).returns.toEqualTypeOf<AreaClue[]>();
    expectTypeOf<PuzzleV2["rules"]["regionShape"]>().toEqualTypeOf<undefined>();
    expectTypeOf<PuzzleV1["rules"]["runs"]>().toEqualTypeOf<undefined>();
    expectTypeOf<PuzzleV2["rules"]["runs"]>().toEqualTypeOf<undefined>();
    expectTypeOf<PuzzleV3["rules"]["runs"]>().toEqualTypeOf<undefined>();
    expectTypeOf<PuzzleV4["rules"]["runs"]>().toEqualTypeOf<Runs | null>();
    expectTypeOf<PuzzleV4["rules"]["regionShape"]>().toEqualTypeOf<RegionShape | null>();
    expectTypeOf<RunLine>().toEqualTypeOf<number[] | null>();
    expectTypeOf<Runs>().toEqualTypeOf<{ ink: "blue" | "yellow"; rows: RunLine[]; columns: RunLine[] }>();
    expectTypeOf(runsOf).returns.toEqualTypeOf<Runs | null>();
    expectTypeOf<PuzzleV3["rules"]["regionShape"]>().toEqualTypeOf<RegionShape | null>();
    expectTypeOf<RegionShape>().toEqualTypeOf<{
      cells: [x: number, y: number][];
      transformations: "rotations";
    }>();
    expectTypeOf(regionShapeOf).returns.toEqualTypeOf<RegionShape | null>();
    expectTypeOf<PuzzleV1["answerMode"]>().toEqualTypeOf<undefined>();
    expectTypeOf<PuzzleV2["answerMode"]>().toEqualTypeOf<AnswerMode>();
    expectTypeOf<PuzzleV2["relations"]>().toEqualTypeOf<RelationClue[]>();
    expectTypeOf<RelationClue>().toEqualTypeOf<[a: number, b: number, relation: "same" | "different"]>();

    const v1: PuzzleV1 = decodePuzzle(readFixture("unique.json")) as PuzzleV1;
    // @ts-expect-error A version 1 puzzle cannot carry an answer mode.
    const mixed: PuzzleV1 = { ...v1, answerMode: "both" };
    // @ts-expect-error A version 2 puzzle requires relations.
    const partial: PuzzleV2 = { ...v1, version: 2, answerMode: "colors" };
    const v2: PuzzleV2 = { ...v1, version: 2, answerMode: "borders", relations: [] };
    // @ts-expect-error A version 2 puzzle cannot carry a region shape.
    const shapedV2: PuzzleV2 = { ...v2, rules: { ...v2.rules, regionShape: null } };
    // @ts-expect-error A version 3 puzzle requires a region shape, even if it is null.
    const unshaped: PuzzleV3 = { ...v2, version: 3 };
    const v3: PuzzleV3 = { ...v2, version: 3, rules: { ...v2.rules, regionShape: null } };
    // @ts-expect-error A version 3 puzzle cannot carry run clues.
    const cluedV3: PuzzleV3 = { ...v3, rules: { ...v3.rules, runs: null } };
    // @ts-expect-error A version 4 puzzle requires run clues, even if they are null.
    const unclued: PuzzleV4 = { ...v3, version: 4 };
    const v4: PuzzleV4 = { ...v3, version: 4, rules: { ...v3.rules, runs: null } };
    // @ts-expect-error A version 4 puzzle cannot carry area clues.
    const markedV4: PuzzleV4 = { ...v4, areas: [] };
    // @ts-expect-error A version 5 puzzle requires area clues, even if there are none.
    const unmarked: PuzzleV5 = { ...v4, version: 5 };
    const v5: PuzzleV5 = { ...v4, version: 5, areas: [[0, 64]] };
    expect([mixed, partial, shapedV2, unshaped, cluedV3, unclued, v4, markedV4, unmarked, v5]).toHaveLength(10);
  });
});

describe("topology", () => {
  it("lists active cells and internal edges in answer order", () => {
    const puzzle = decodePuzzle(readFixture("none.json"));
    expect(activeCells(puzzle)).toEqual([0, 1, 2, 3, 4]);
    expect(internalEdges(puzzle)).toEqual([
      [0, 1],
      [0, 3],
      [1, 2],
      [1, 4],
      [3, 4],
    ]);
  });

  it("matches the edges listed in every expected answer", () => {
    for (const name of puzzleFiles) {
      const puzzle = decodePuzzle(readFixture(name));
      for (const answer of expected[name].solutions) {
        expect(answer.edges.map(([a, b]) => [a, b])).toEqual(internalEdges(puzzle));
        expect(answer.colors.map(([cell]) => cell)).toEqual(activeCells(puzzle));
      }
    }
  });
});

describe("engine messages", () => {
  it("preserves version 2 clues in requests and rejects mixed versions", () => {
    const puzzle = modes[0]!.puzzle;
    const request = { op: "solve", puzzle };
    const decoded = decodeRequest(request);
    expect(decoded).toEqual(request);
    expect(colorPuzzle(decoded.puzzle).relations?.[0]).not.toBe(puzzle.relations?.[0]);
    expect(() => decodeRequest({ op: "solve", puzzle: { ...puzzle, version: 1 } })).toThrow();
    expect(() => decodeRequest({ op: "solve", puzzle: { ...puzzle, answerMode: "borders" } })).toThrow();
  });

  it("preserves version 3 shapes in requests", () => {
    const puzzle = shapeExample("three by two, L shape alone");
    expect(decodeRequest({ op: "solve", puzzle })).toEqual({ op: "solve", puzzle });
    expect(() =>
      decodeRequest({ op: "solve", puzzle: { ...puzzle, version: 2 } }),
    ).toThrow(/regionShape/);
  });

  it("preserves version 4 run clues in requests", () => {
    const puzzle = runsExample(LITTLE_KEY);
    expect(decodeRequest({ op: "solve", puzzle })).toEqual({ op: "solve", puzzle });
    expect(() => decodeRequest({ op: "solve", puzzle: { ...puzzle, version: 3 } })).toThrow(/runs/);
  });

  it("preserves version 5 area clues in requests", () => {
    const puzzle = areasExample("Ring, C3 is 3 then B1 is 2 then A1 is 3, listed late first");
    const decoded = decodeRequest({ op: "solve", puzzle });
    expect(decoded).toEqual({ op: "solve", puzzle });
    expect(areasOf(colorPuzzle(decoded.puzzle))[0]).not.toBe(puzzle.areas[0]);
    expect(() => decodeRequest({ op: "solve", puzzle: { ...puzzle, version: 4 } })).toThrow(/areas/);
  });

  it("decodes requests and responses", () => {
    const puzzle = readFixture("unique.json");
    expect(decodeRequest({ op: "solve", puzzle, limit: 10 })).toMatchObject({ limit: 10 });
    expect(() => decodeRequest({ op: "solve", puzzle, limit: 0 })).toThrow(/node budget/);
    expect(() => decodeRequest({ op: "explain", puzzle })).toThrow(/Invalid engine request/);
    // These answers are malformed whatever the puzzle; tiles.test.ts covers the last two.
    const unreadable = new Set([
      "answer with an unknown field",
      "tiles: answer with both colors and tiles",
      "tiles: answer with a lowercase tile",
    ]);
    for (const entry of checks.filter((check) => !unreadable.has(check.name))) {
      expect(decodeRequest({ op: "check", puzzle: checkPuzzle(entry), answer: entry.answer }).op).toBe(
        "check",
      );
    }
    for (const response of Object.values(expected)) {
      expect(decodeResponse(response)).toEqual(response);
    }
    expect(decodeResponse({ status: "invalid", message: "x" })).toEqual({ status: "invalid", message: "x" });
    expect(() => decodeResponse({ status: "unique", solutions: [] })).toThrow(/cannot carry 0/);
    expect(() => decodeResponse({ status: "valid", message: "x" })).toThrow();
  });

  it("decodes answer structure only", () => {
    expect(decodeAnswer(expected["unique.json"].solutions[0])).toEqual(
      expected["unique.json"].solutions[0],
    );
    expect(() => decodeAnswer({ colors: [[0, "green"]], edges: [] })).toThrow(/Invalid answer/);
  });
});
