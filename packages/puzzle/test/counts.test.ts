import { describe, expect, expectTypeOf, it } from "vitest";
import {
  activeCells,
  answerModeOf,
  countCells,
  countsOf,
  decodePuzzle,
  decodeRequest,
  formatPuzzle,
  MAX_COUNT,
  MAX_COUNTS,
  PUZZLE_VERSION,
} from "../src/index.ts";
import type {
  Answer,
  CountClue,
  CountDisplay,
  CountTarget,
  Puzzle,
  PuzzleV7,
  PuzzleV8,
} from "../src/index.ts";
import { enumerateAnswers, searchColorings, statusOf } from "./enumerate.ts";
import {
  accepted,
  areas,
  cellShapes,
  checks,
  colorPuzzle,
  counts,
  differences,
  malformed,
  modes,
  puzzleFiles,
  readFixture,
  runs,
  shapes,
} from "./fixtures.ts";

function countsExample(name: string): PuzzleV8 {
  const entry = counts.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No count example named ${name}`);
  const puzzle = decodePuzzle(entry.puzzle);
  if (puzzle.version !== 8) throw new Error(`Expected version 8 for ${name}`);
  return puzzle;
}

/** Every example puzzle and file of versions 1 to 7. */
const olderPuzzles = (): Puzzle[] => [
  ...puzzleFiles.map((name) => decodePuzzle(readFixture(name))),
  ...[...modes, ...shapes, ...runs, ...areas, ...differences, ...cellShapes].map((entry) => decodePuzzle(entry.puzzle)),
];

const count = (name: string): number => enumerateAnswers(countsExample(name)).length;

/** The blue cells of each answer, in ascending order. */
const blueCells = (answers: Answer[]): number[][] =>
  answers.map((answer) => answer.colors.filter(([, color]) => color === "blue").map(([cell]) => cell));

const keys = (answers: Answer[]): string[] => answers.map((answer) => JSON.stringify(answer)).sort();

/** The number of answer variables, which bounds what full enumeration can afford. */
const variables = (puzzle: Puzzle): number => activeCells(puzzle).length;

describe("count clue files", () => {
  it.each(counts.map((entry) => [entry.name, entry.puzzle] as const))(
    "decodes version 8 example %s and round-trips it through the canonical text",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      const text = formatPuzzle(puzzle);
      expect(JSON.parse(text)).toEqual(input);
      expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
      expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
    },
  );

  it("writes count clues after the shapes, one per line, with fields in a fixed order", () => {
    const text = formatPuzzle(countsExample("One crossing with the counts listed in reverse"));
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
      "differences",
      "shapes",
      "counts",
      "rules",
    ]);
    expect(text).toContain(
      '\n  "shapes": [],\n  "counts": [\n' +
        '    { "color": "blue", "count": 1, "target": { "kind": "path", "cells": [3, 4, 1, 2, 5] }, "display": "solid" },\n' +
        '    { "color": "blue", "count": 1, "target": { "kind": "row", "index": 0 }, "display": "start" }\n' +
        '  ],\n  "rules": {',
    );
    for (const clue of JSON.parse(text).counts) expect(Object.keys(clue)).toEqual(["color", "count", "target", "display"]);
    expect(formatPuzzle(countsExample("Borders mode, version 8 without counts"))).toContain('\n  "shapes": [],\n  "counts": [],\n');
    for (const puzzle of olderPuzzles()) expect(formatPuzzle(puzzle)).not.toContain("counts");
  });

  it("keeps a path's direction and the clues' order through the canonical text", () => {
    const reversed = countsExample("One crossing with the path reversed");
    expect(formatPuzzle(reversed)).toContain('"cells": [5, 2, 1, 4, 3]');
    const text = formatPuzzle(decodePuzzle(JSON.parse(formatPuzzle(countsExample("Around the bend")))));
    expect(countsOf(decodePuzzle(JSON.parse(text)))).toEqual(countsOf(countsExample("Around the bend")));
  });

  it("keeps the version 7 layout and adds only the counts line in version 8", () => {
    for (const entry of cellShapes) {
      const v7 = decodePuzzle(entry.puzzle) as PuzzleV7;
      const v8: PuzzleV8 = { ...v7, version: 8, counts: [] };
      expect(formatPuzzle(v8)).toBe(
        formatPuzzle(v7)
          .replace('"version": 7,', '"version": 8,')
          .replace(/\n {2}"rules": /, '\n  "counts": [],\n  "rules": '),
      );
    }
  });

  it("reads the count clues of every version", () => {
    for (const puzzle of olderPuzzles()) expect(countsOf(puzzle)).toEqual([]);
    expect(countsOf(countsExample("One crossing"))).toEqual([
      { color: "blue", count: 1, target: { kind: "row", index: 0 }, display: "start" },
      { color: "blue", count: 1, target: { kind: "path", cells: [3, 4, 1, 2, 5] }, display: "solid" },
    ]);
  });

  it("returns count clues that do not share objects with the input", () => {
    const input = counts.find((entry) => entry.name === "One crossing")!.puzzle as PuzzleV8;
    const copy = countsOf(decodePuzzle(input));
    expect(copy).toEqual(input.counts);
    expect(copy).not.toBe(input.counts);
    expect(copy[1]).not.toBe(input.counts[1]);
    expect(copy[1]!.target).not.toBe(input.counts[1]!.target);
    const path = copy[1]!.target;
    if (path.kind !== "path") throw new Error("Expected a path");
    path.cells.push(0);
    expect(input.counts[1]!.target).toEqual({ kind: "path", cells: [3, 4, 1, 2, 5] });
  });

  it("lists the cells each target counts", () => {
    const bend = countsExample("Around the bend");
    // Column B skips the hole at B2; row 1 reads left to right.
    expect(countCells(bend, { kind: "column", index: 1 })).toEqual([1, 7]);
    expect(countCells(bend, { kind: "row", index: 1 })).toEqual([3, 5]);
    expect(countCells(bend, { kind: "row", index: 0 })).toEqual([0, 1, 2]);
    expect(countCells(bend, { kind: "column", index: 2 })).toEqual([2, 5, 8]);
    // A path keeps its stored order, and the result is a copy.
    const target: CountTarget = { kind: "path", cells: [2, 5, 8, 7, 6, 3] };
    const cells = countCells(bend, target);
    expect(cells).toEqual([2, 5, 8, 7, 6, 3]);
    expect(cells).not.toBe(target.cells);
    // A line of holes counts nothing, and so does a line off the board.
    const holes = decodePuzzle(accepted.find((entry) => entry.name === "version 8 count on a line of holes")!.input);
    expect(countCells(holes, { kind: "column", index: 1 })).toEqual([]);
    expect(countCells(bend, { kind: "row", index: 3 })).toEqual([]);
    expect(countCells(bend, { kind: "column", index: -1 })).toEqual([]);
  });

  it("keeps count limits as later versions add features", () => {
    expect(PUZZLE_VERSION).toBeGreaterThanOrEqual(8);
    expect(MAX_COUNTS).toBe(64);
    expect(MAX_COUNT).toBe(64);
  });
});

describe("malformed count clues", () => {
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

  it("requires counts in version 8 only, even when there are none", () => {
    expect(messageFor("version 8 without counts")).toBe("Invalid puzzle:\n- counts: Missing key");
    expect(messageFor("version 8 without shapes")).toBe("Invalid puzzle:\n- shapes: Missing key");
    expect(messageFor("version 8 written as a string")).toMatch(/^Unsupported puzzle version "8"/);
    expect(messageFor("version 7 with an empty counts list")).toBe("Invalid puzzle:\n- counts: Expected no excess property");
    for (const version of [1, 2, 3, 4, 5, 6, 7]) {
      expect(messageFor(`version ${version} with counts`)).toBe("Invalid puzzle:\n- counts: Expected no excess property");
    }
  });

  it("refuses count clues in borders mode, which has no colors", () => {
    for (const name of ["borders mode with a count clue", "borders mode with a path count clue"]) {
      expect(messageFor(name)).toBe(
        "Invalid puzzle:\n- counts: A borders-only puzzle has no color answers, so it cannot have count clues",
      );
    }
  });

  it("locates problems with the list and its entries", () => {
    for (const name of ["counts as an object", "counts null"]) expect(messageFor(name)).toBe("Invalid puzzle:\n- counts: Expected array");
    expect(messageFor("65 count clues")).toBe("Invalid puzzle:\n- counts: Expected at most 64 count clues");
    expect(messageFor("count clue as a tuple")).toBe("Invalid puzzle:\n- counts[0]: Expected object");
    for (const field of ["color", "count", "target", "display"]) {
      expect(messageFor(`count clue without a ${field}`)).toBe(`Invalid puzzle:\n- counts[0].${field}: Missing key`);
    }
    expect(messageFor("count clue with an excess property")).toBe("Invalid puzzle:\n- counts[0].label: Expected no excess property");
    expect(messageFor("count clue with an unknown color")).toBe('Invalid puzzle:\n- counts[0].color: Expected "blue" | "yellow"');
    for (const name of ["negative count", "count of 65"]) {
      expect(messageFor(name)).toBe("Invalid puzzle:\n- counts[0].count: Expected an integer from 0 to 64");
    }
    expect(messageFor("fractional count")).toBe("Invalid puzzle:\n- counts[0].count: Expected an integer");
    expect(messageFor("count as a string")).toBe("Invalid puzzle:\n- counts[0].count: Expected number");
  });

  it("names the kinds of target and the fields each kind takes", () => {
    for (const name of ["count target without a kind", "count target of an unknown kind", "count target as a list of cells"]) {
      expect(messageFor(name)).toBe(
        'Invalid puzzle:\n- counts[0].target: Expected a target object whose kind is "row", "column" or "path"',
      );
    }
    expect(messageFor("row target with cells")).toBe("Invalid puzzle:\n- counts[0].target.cells: Expected no excess property");
    expect(messageFor("row target without an index")).toBe("Invalid puzzle:\n- counts[0].target.index: Missing key");
    expect(messageFor("path target with an index")).toBe(
      "Invalid puzzle:\n- counts[0].target.index: Expected no excess property\n- counts[0].target.cells: Missing key",
    );
  });

  it("keeps rows and columns on the board", () => {
    expect(messageFor("negative row index")).toBe(
      "Invalid puzzle:\n- counts[0].target.index: Expected a line index (an integer of at least 0)",
    );
    expect(messageFor("fractional column index")).toBe("Invalid puzzle:\n- counts[0].target.index: Expected an integer");
    expect(messageFor("row index outside the board")).toBe(
      "Invalid puzzle:\n- counts[0].target.index: Row 2 is outside the board (rows 0 to 1)",
    );
    expect(messageFor("column index outside the board")).toBe(
      "Invalid puzzle:\n- counts[0].target.index: Column 3 is outside the board (columns 0 to 2)",
    );
  });

  it("requires a path of 2 to 64 distinct active cells, each beside the one before", () => {
    for (const name of ["path of one cell", "empty path"]) {
      expect(messageFor(name)).toBe("Invalid puzzle:\n- counts[0].target.cells: Expected a path of at least 2 cells");
    }
    expect(messageFor("path of 65 cells")).toBe("Invalid puzzle:\n- counts[0].target.cells: Expected a path of at most 64 cells");
    expect(messageFor("path visiting a cell twice")).toBe("Invalid puzzle:\n- counts[0].target.cells[4]: The path visits cell 0 twice");
    expect(messageFor("path through a hole")).toBe("Invalid puzzle:\n- counts[0].target.cells[1]: Cell 1 is a hole");
    expect(messageFor("path outside the board")).toBe(
      "Invalid puzzle:\n- counts[0].target.cells[1]: Cell 6 is outside the board (0 to 5)",
    );
    expect(messageFor("path with a negative cell")).toBe(
      "Invalid puzzle:\n- counts[0].target.cells[0]: Expected a cell ID (an integer of at least 0)",
    );
    expect(messageFor("path with a cell as a string")).toBe("Invalid puzzle:\n- counts[0].target.cells[0]: Expected number");
    for (const [name, a, b] of [
      ["path skipping a cell", 0, 2],
      ["path joining cells diagonally", 0, 4],
      ["path wrapping from one row to the next", 2, 3],
    ] as const) {
      expect(messageFor(name)).toBe(
        `Invalid puzzle:\n- counts[0].target.cells[1]: Cells ${a} and ${b} are consecutive in the path but do not share a side`,
      );
    }
  });

  it("pairs each display with its kind of target", () => {
    expect(messageFor("row count drawn as a solid path")).toBe(
      'Invalid puzzle:\n- counts[0].display: Expected "start" or "end" for a row, not "solid"',
    );
    expect(messageFor("column count drawn dashed")).toBe(
      'Invalid puzzle:\n- counts[0].display: Expected "start" or "end" for a column, not "dashed"',
    );
    for (const display of ["start", "end"]) {
      expect(messageFor(`path count labeled at the ${display}`)).toBe(
        `Invalid puzzle:\n- counts[0].display: Expected "solid" or "dashed" for a path, not "${display}"`,
      );
    }
    expect(messageFor("count with an unknown display")).toBe(
      'Invalid puzzle:\n- counts[0].display: Expected "start" | "end" | "solid" | "dashed"',
    );
  });

  it("keeps repeated, contradictory and impossible counts editable", () => {
    for (const name of [
      "version 8 with 64 counts that repeat, agree and contradict",
      "version 8 counts of 0 and 64 whatever the target",
      "version 8 count on a line of holes",
      "version 8 largest board with a 64-cell path",
      "version 8 paths that share cells and cross",
      "version 8 borders mode with an empty counts list",
    ]) {
      const entry = accepted.find((candidate) => candidate.name === name)!;
      expect(decodePuzzle(entry.input)).toEqual(entry.input);
    }
  });
});

describe("count clue examples", () => {
  it("cover version 8 in colors and both modes with each status, and borders mode without counts", () => {
    expect(counts.every((entry) => entry.puzzle.version === 8)).toBe(true);
    expect(new Set(counts.map((entry) => entry.puzzle.answerMode))).toEqual(new Set(["colors", "borders", "both"]));
    expect(new Set(counts.map((entry) => entry.status))).toEqual(new Set(["none", "unique", "multiple"]));
    for (const entry of counts) {
      if (entry.puzzle.answerMode === "borders") expect(countsOf(entry.puzzle)).toEqual([]);
    }
    expect(new Set(counts.map((entry) => entry.name)).size).toBe(counts.length);
  });

  it.each(counts.map((entry) => [entry.name, entry] as const))(
    "%s has the expected status by independent enumeration",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      const answers = enumerateAnswers(puzzle);
      expect(statusOf(answers)).toBe(entry.status);
      // Assigning one cell at a time and pruning counts finds exactly the same colorings.
      if (answerModeOf(puzzle) === "colors" && variables(puzzle) <= 16) {
        expect(keys(searchColorings(puzzle))).toEqual(keys(answers));
        expect(keys(enumerateAnswers(puzzle, "all"))).toEqual(keys(answers));
      }
    },
  );

  it("count the issue's one crossing answers as each clue is removed or the path changes", () => {
    expect(blueCells(enumerateAnswers(countsExample("One crossing")))).toEqual([[0, 4]]);
    expect(
      [
        "One crossing without A1 blue",
        "One crossing without the row count",
        "One crossing without the path count",
        "One crossing without B1-B2 different",
      ].map(count),
    ).toEqual([2, 2, 4, 3]);
    const byPathCount = [0, 1, 2, 3, 4, 5].map((n) =>
      count(n === 1 ? "One crossing" : `One crossing with ${n} blue on the path`),
    );
    expect(byPathCount).toEqual([0, 1, 2, 1, 0, 0]);
    expect(count("One crossing with the path stopped at C1")).toBe(2);
    expect(blueCells(enumerateAnswers(countsExample("One crossing with the path stopped at C1")))).toContainEqual([0, 4]);
  });

  it("leave the one crossing answer alone when a label moves or a path turns around or changes stroke", () => {
    const want = enumerateAnswers(countsExample("One crossing"));
    for (const name of [
      "One crossing with the row label at the end",
      "One crossing with the path reversed",
      "One crossing with a dashed path",
      "One crossing with the counts listed in reverse",
    ]) {
      expect(enumerateAnswers(countsExample(name))).toEqual(want);
    }
  });

  it("count the issue's around the bend answers as each clue is removed or the yellow count changes", () => {
    expect(blueCells(enumerateAnswers(countsExample("Around the bend")))).toEqual([[2, 5, 7]]);
    expect(
      [
        "Around the bend without the column B count",
        "Around the bend without the row 1 count",
        "Around the bend without the blue path",
        "Around the bend without the yellow path",
        "Around the bend without A1-B1 same",
      ].map(count),
    ).toEqual([4, 2, 4, 8, 7]);
    const byYellow = [0, 1, 2, 3, 4, 5, 6].map((n) =>
      count(n === 3 ? "Around the bend" : `Around the bend with ${n} yellow on the long path`),
    );
    expect(byYellow).toEqual([1, 3, 3, 1, 0, 0, 0]);
    expect(count("Around the bend with C1-C2 different")).toBe(0);
    // Both paths use C1-C2, and each lists its own cells.
    const [, , top, around] = countsOf(countsExample("Around the bend"));
    expect(countCells(countsExample("Around the bend"), top!.target)).toEqual([0, 1, 2, 5]);
    expect(countCells(countsExample("Around the bend"), around!.target)).toEqual([2, 5, 8, 7, 6, 3]);
  });

  it("check zero, all, too many and contradicting totals", () => {
    expect(blueCells(enumerateAnswers(countsExample("Row of three, zero blue")))).toEqual([[]]);
    expect(blueCells(enumerateAnswers(countsExample("Row of three, all three blue")))).toEqual([[0, 1, 2]]);
    expect(count("Row of three, four blue is too many")).toBe(0);
    expect(count("Row of three, a path asking for more cells than it has")).toBe(0);
    expect(count("Row of three, one blue and two blue conflict")).toBe(0);
    expect(count("Row of three, one blue and one yellow conflict")).toBe(0);
    // A1 must be the second blue of A1-B1-B2, so A2 is yellow, B2 blue and B1 yellow.
    expect(blueCells(enumerateAnswers(countsExample("Two by two, overlapping paths settle every cell")))).toEqual([[0, 3]]);
  });

  it("never duplicate answers for repeated or agreeing clues", () => {
    const once = enumerateAnswers(countsExample("Row of three, one blue"));
    expect(once).toHaveLength(3);
    expect(enumerateAnswers(countsExample("Row of three, one blue repeated"))).toEqual(once);
    expect(enumerateAnswers(countsExample("Row of three, one blue and two yellow agree"))).toEqual(once);
  });

  it("combine with fixed colors, alternation, relations, runs and holes", () => {
    expect(count("Fixed blue cells exceed the row count")).toBe(0);
    expect(count("Fixed yellow cells leave too little room")).toBe(0);
    expect(blueCells(enumerateAnswers(countsExample("Alternation with two blue in row 1")))).toEqual([[0, 2, 4]]);
    expect(count("Alternation forbids three blue in row 1")).toBe(0);
    expect(count("Alternation with a path of one blue on two cells")).toBe(2);
    expect(blueCells(enumerateAnswers(countsExample("Relations chain the path")))).toEqual([[2, 3]]);
    expect(count("Runs with two yellow in column A")).toBe(2);
    expect(blueCells(enumerateAnswers(countsExample("Runs with two yellow in column A and two blue on B1-B2")))).toEqual([[1, 2, 4]]);
    // With yellow as ink, a run of two leaves exactly one blue cell, so the blue count agrees.
    expect(count("Runs with yellow ink and a blue count")).toBe(2);
    expect(count("Hole in row 1 with two blue")).toBe(8);
    expect(count("Hole in row 1 with two blue and one yellow in column B")).toBe(4);
    expect(count("Column of holes counts zero blue")).toBe(16);
    expect(count("Column of holes cannot hold one blue")).toBe(0);
    expect(count("Path around a hole")).toBe(4);
  });

  it("stay separate from partitions and every border rule in both mode", () => {
    const two = enumerateAnswers(countsExample("Both mode, one coloring and two partitions"));
    expect(two).toHaveLength(2);
    expect(new Set(two.map((answer) => JSON.stringify(answer.colors))).size).toBe(1);
    expect(new Set(two.map((answer) => JSON.stringify(answer.edges))).size).toBe(2);
    expect(count("Both mode, one coloring and one partition")).toBe(1);
    expect(count("Both mode, counts beside region size 3")).toBe(3);
    expect(count("Both mode, counts beside region shape L and alternation")).toBe(2);
    expect(count("Both mode, counts beside areas and differences")).toBe(1);
    expect(count("Both mode, counts beside a shape clue")).toBe(12);
    // A path crossing fixed sides and relations still counts only colors: A1 and one of B2 or C2.
    const crossing = enumerateAnswers(countsExample("Both mode, a path crossing fixed sides and relations"));
    expect(crossing).toHaveLength(8);
    const onPath = blueCells(crossing).map((blue) => JSON.stringify(blue.filter((cell) => [0, 1, 4, 5].includes(cell))));
    expect(new Set(onPath)).toEqual(new Set([JSON.stringify([0, 4]), JSON.stringify([0, 5])]));
    expect(count("Both mode, runs and counts")).toBe(3);
  });

  it("count the cells of a 64-cell path without enumerating every coloring", () => {
    expect(countsOf(countsExample("Eight by eight, a 64-cell path with eight yellow"))[0]!.target).toMatchObject({ kind: "path" });
    expect(blueCells(enumerateAnswers(countsExample("Eight by eight, a 64-cell path with eight yellow")))[0]).toHaveLength(56);
    expect(count("Eight by eight, a 64-cell path with nine yellow")).toBe(0);
    expect(count("Eight by eight, a 64-cell path with 64 blue")).toBe(1);
  });

  it("include version 8 check answers of every verdict", () => {
    const v8 = checks.filter((entry) => typeof entry.puzzle !== "string" && entry.puzzle.version === 8);
    expect(new Set(v8.map((entry) => entry.status))).toEqual(new Set(["valid", "invalid", "error"]));
  });
});

describe("count clue messages and types", () => {
  it("preserves version 8 count clues in requests", () => {
    const puzzle = countsExample("Around the bend");
    const decoded = decodeRequest({ op: "solve", puzzle });
    expect(decoded).toEqual({ op: "solve", puzzle });
    expect(countsOf(colorPuzzle(decoded.puzzle))[0]).not.toBe(puzzle.counts[0]);
    expect(() => decodeRequest({ op: "solve", puzzle: { ...puzzle, version: 7 } })).toThrow(/counts/);
    const { counts: _omitted, ...withoutCounts } = puzzle;
    expect(() => decodeRequest({ op: "solve", puzzle: withoutCounts })).toThrow(/counts/);
  });

  it("describe counts as a required field of version 8 only", () => {
    expectTypeOf<CountClue>().toEqualTypeOf<{ color: "blue" | "yellow"; count: number; target: CountTarget; display: CountDisplay }>();
    expectTypeOf<CountDisplay>().toEqualTypeOf<"start" | "end" | "solid" | "dashed">();
    expectTypeOf<PuzzleV8["counts"]>().toEqualTypeOf<CountClue[]>();
    expectTypeOf<PuzzleV8["shapes"]>().toEqualTypeOf<PuzzleV7["shapes"]>();
    expectTypeOf<PuzzleV8["rules"]>().toEqualTypeOf<PuzzleV7["rules"]>();
    expectTypeOf<PuzzleV7["counts"]>().toEqualTypeOf<undefined>();
    expectTypeOf(countsOf).returns.toEqualTypeOf<CountClue[]>();

    const v7 = decodePuzzle(cellShapes[0]!.puzzle) as PuzzleV7;
    // @ts-expect-error A version 7 puzzle cannot carry count clues.
    const countedV7: PuzzleV7 = { ...v7, counts: [] };
    // @ts-expect-error A version 8 puzzle requires count clues, even if there are none.
    const uncounted: PuzzleV8 = { ...v7, version: 8 };
    // @ts-expect-error A row target has an index, not cells.
    const rowCells: CountTarget = { kind: "row", cells: [0, 1] };
    const v8: PuzzleV8 = {
      ...v7,
      version: 8,
      counts: [{ color: "yellow", count: 0, target: { kind: "column", index: 0 }, display: "end" }],
    };
    expect([countedV7, uncounted, rowCells, v8]).toHaveLength(4);
  });
});
