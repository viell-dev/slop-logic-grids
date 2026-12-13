import { describe, expect, expectTypeOf, it } from "vitest";
import {
  activeCells,
  answerModeOf,
  chainsOf,
  decodePuzzle,
  decodeRequest,
  formatPuzzle,
  MAX_CHAINS,
  MAX_PATH_CELLS,
  PUZZLE_VERSION,
} from "../src/index.ts";
import type { Answer, ChainClue, ChainDisplay, ChainJoin, Color, Puzzle, PuzzleV8, PuzzleV9, Relation } from "../src/index.ts";
import { chainVerdict, enumerateAnswers, searchColorings, statusOf } from "./enumerate.ts";
import {
  accepted,
  areas,
  cellShapes,
  chains,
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

function chainsExample(name: string): PuzzleV9 {
  const entry = chains.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No path condition example named ${name}`);
  const puzzle = decodePuzzle(entry.puzzle);
  if (puzzle.version !== 9) throw new Error(`Expected version 9 for ${name}`);
  return puzzle;
}

/** Every example puzzle and file of versions 1 to 8. */
const olderPuzzles = (): Puzzle[] => [
  ...puzzleFiles.map((name) => decodePuzzle(readFixture(name))),
  ...[...modes, ...shapes, ...runs, ...areas, ...differences, ...cellShapes, ...counts].map((entry) => decodePuzzle(entry.puzzle)),
];

const count = (name: string): number => enumerateAnswers(chainsExample(name)).length;

/** The blue cells of each answer, in ascending order. */
const blueCells = (answers: Answer[]): number[][] =>
  answers.map((answer) => answer.colors.filter(([, color]) => color === "blue").map(([cell]) => cell));

const keys = (answers: Answer[]): string[] => answers.map((answer) => JSON.stringify(answer)).sort();

const marks = (...colors: Array<Color | null>): Map<number, Color> =>
  new Map(colors.flatMap((color, cell): Array<[number, Color]> => (color === null ? [] : [[cell, color]])));

describe("path condition files", () => {
  it.each(chains.map((entry) => [entry.name, entry.puzzle] as const))(
    "decodes version 9 example %s and round-trips it through the canonical text",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      const text = formatPuzzle(puzzle);
      expect(JSON.parse(text)).toEqual(input);
      expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
      expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
    },
  );

  it("writes path conditions after the counts, one per line, with fields in a fixed order", () => {
    const text = formatPuzzle(chainsExample("Crossing conditions"));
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
      "chains",
      "rules",
    ]);
    expect(text).toContain(
      '\n  ],\n  "chains": [\n' +
        '    { "cells": [0, 1, 4, 5], "steps": ["different", "different", "same"], "join": "all", "negate": true, "display": "solid" },\n' +
        '    { "cells": [3, 4, 1, 2], "steps": ["same", "different", "different"], "join": "any", "negate": false, "display": "solid" }\n' +
        '  ],\n  "rules": {',
    );
    for (const clue of JSON.parse(text).chains) expect(Object.keys(clue)).toEqual(["cells", "steps", "join", "negate", "display"]);
    expect(formatPuzzle(chainsExample("Borders mode, version 9 without conditions"))).toContain('\n  "counts": [],\n  "chains": [],\n');
    for (const puzzle of olderPuzzles()) expect(formatPuzzle(puzzle)).not.toContain("chains");
  });

  it("keeps the version 8 layout and adds only the chains line in version 9", () => {
    for (const entry of counts) {
      const v8 = decodePuzzle(entry.puzzle) as PuzzleV8;
      const v9: PuzzleV9 = { ...v8, version: 9, chains: [] };
      expect(formatPuzzle(v9)).toBe(
        formatPuzzle(v8)
          .replace('"version": 8,', '"version": 9,')
          .replace(/\n {2}"rules": /, '\n  "chains": [],\n  "rules": '),
      );
    }
  });

  it("keeps each path's direction, its steps' order and the list order through the canonical text", () => {
    for (const name of ["Crossing conditions with the first path reversed", "Crossing conditions listed in reverse", "Row of three, the example reversed"]) {
      const puzzle = chainsExample(name);
      expect(chainsOf(decodePuzzle(JSON.parse(formatPuzzle(puzzle))))).toEqual(chainsOf(puzzle));
    }
    expect(formatPuzzle(chainsExample("Crossing conditions with the first path reversed"))).toContain(
      '"cells": [5, 4, 1, 0], "steps": ["same", "different", "different"]',
    );
  });

  it("reads the path conditions of every version", () => {
    for (const puzzle of olderPuzzles()) expect(chainsOf(puzzle)).toEqual([]);
    expect(chainsOf(chainsExample("Row of three, not both steps change"))).toEqual([
      { cells: [0, 1, 2], steps: ["different", "different"], join: "all", negate: true, display: "solid" },
    ]);
  });

  it("returns path conditions that do not share objects with the input", () => {
    const input = chains.find((entry) => entry.name === "Crossing conditions")!.puzzle as PuzzleV9;
    const copy = chainsOf(decodePuzzle(input));
    expect(copy).toEqual(input.chains);
    expect(copy).not.toBe(input.chains);
    expect(copy[0]).not.toBe(input.chains[0]);
    copy[0]!.cells.push(2);
    copy[0]!.steps.push("same");
    expect(input.chains[0]).toEqual({ cells: [0, 1, 4, 5], steps: ["different", "different", "same"], join: "all", negate: true, display: "solid" });
  });

  it("keeps version 9 or later for new puzzles, with up to 64 conditions of up to 64 cells", () => {
    expect(PUZZLE_VERSION).toBeGreaterThanOrEqual(9);
    expect(MAX_CHAINS).toBe(64);
    expect(MAX_PATH_CELLS).toBe(64);
  });
});

describe("malformed path conditions", () => {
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
  const excess = "Invalid puzzle:\n- chains: Expected no excess property";

  it("requires chains in version 9 only, even when there are none", () => {
    expect(messageFor("version 9 without chains")).toBe("Invalid puzzle:\n- chains: Missing key");
    expect(messageFor("version 9 without counts")).toBe("Invalid puzzle:\n- counts: Missing key");
    expect(messageFor("version 9 written as a string")).toMatch(/^Unsupported puzzle version "9"/);
    expect(messageFor("version 8 with an empty chains list")).toBe(excess);
    for (const version of [1, 2, 3, 4, 5, 6, 7, 8]) expect(messageFor(`version ${version} with chains`)).toBe(excess);
  });

  it("refuses path conditions in borders mode, which has no colors", () => {
    expect(messageFor("borders mode with a path condition")).toBe(
      "Invalid puzzle:\n- chains: A borders-only puzzle has no color answers, so it cannot have path conditions",
    );
  });

  it("locates problems with the list and its entries, and accepts no expressions", () => {
    for (const name of ["chains as an object", "chains null"]) expect(messageFor(name)).toBe("Invalid puzzle:\n- chains: Expected array");
    expect(messageFor("65 path conditions")).toBe("Invalid puzzle:\n- chains: Expected at most 64 path conditions");
    for (const name of ["path condition as a tuple", "path condition as an expression"]) {
      expect(messageFor(name)).toBe("Invalid puzzle:\n- chains[0]: Expected object");
    }
    for (const field of ["cells", "steps", "join", "negate", "display"]) {
      expect(messageFor(`path condition without ${field}`)).toBe(`Invalid puzzle:\n- chains[0].${field}: Missing key`);
    }
    expect(messageFor("path condition with an excess property")).toBe("Invalid puzzle:\n- chains[0].label: Expected no excess property");
    expect(messageFor("path condition with an unknown join")).toBe('Invalid puzzle:\n- chains[0].join: Expected "all" | "any"');
    expect(messageFor("path condition with negate as a string")).toBe("Invalid puzzle:\n- chains[0].negate: Expected boolean");
    expect(messageFor("path condition labeled at the start")).toBe('Invalid puzzle:\n- chains[0].display: Expected "solid" | "dashed"');
  });

  it("requires exactly one same or different step per pair of consecutive cells", () => {
    expect(messageFor("path condition with an unknown step")).toBe('Invalid puzzle:\n- chains[0].steps[1]: Expected "same" | "different"');
    expect(messageFor("path condition with steps as a string")).toBe("Invalid puzzle:\n- chains[0].steps: Expected array");
    for (const [name, found] of [
      ["path condition with too few steps", 1],
      ["path condition with too many steps", 3],
    ] as const) {
      expect(messageFor(name)).toBe(`Invalid puzzle:\n- chains[0].steps: Expected 2 steps, one per pair of consecutive cells, but found ${found}`);
    }
  });

  it("requires a path of 2 to 64 distinct active cells, each beside the one before, like a count's path", () => {
    for (const name of ["path condition of one cell", "empty path condition"]) {
      expect(messageFor(name)).toBe("Invalid puzzle:\n- chains[0].cells: Expected a path of at least 2 cells");
    }
    expect(messageFor("path condition of 65 cells")).toBe("Invalid puzzle:\n- chains[0].cells: Expected a path of at most 64 cells");
    expect(messageFor("path condition visiting a cell twice")).toBe("Invalid puzzle:\n- chains[0].cells[4]: The path visits cell 0 twice");
    expect(messageFor("path condition through a hole")).toBe("Invalid puzzle:\n- chains[0].cells[1]: Cell 1 is a hole");
    expect(messageFor("path condition outside the board")).toBe("Invalid puzzle:\n- chains[0].cells[1]: Cell 6 is outside the board (0 to 5)");
    for (const [name, a, b] of [
      ["path condition skipping a cell", 0, 2],
      ["path condition joining cells diagonally", 0, 4],
      ["path condition wrapping from one row to the next", 2, 3],
    ] as const) {
      expect(messageFor(name)).toBe(
        `Invalid puzzle:\n- chains[0].cells[1]: Cells ${a} and ${b} are consecutive in the path but do not share a side`,
      );
    }
  });

  it("keeps repeated, crossing, contradictory and largest conditions", () => {
    const names = accepted.filter((entry) => entry.name.startsWith("version 9 ")).map((entry) => entry.name);
    expect(names).toHaveLength(7);
    for (const name of names) {
      const entry = accepted.find((candidate) => candidate.name === name)!;
      expect(decodePuzzle(entry.input)).toEqual(entry.input);
    }
    const full = decodePuzzle(accepted.find((entry) => entry.name.startsWith("version 9 with 64 conditions"))!.input);
    expect(chainsOf(full)).toHaveLength(MAX_CHAINS);
    expect(full.counts).toHaveLength(64);
  });
});

describe("path condition meaning", () => {
  const example: ChainClue = { cells: [0, 1, 2], steps: ["different", "different"], join: "all", negate: true, display: "solid" };

  it("settles a step only when both its cells are colored", () => {
    expect(chainVerdict(example, marks("blue", "yellow", "yellow"))).toBe(true);
    expect(chainVerdict(example, marks("blue", "yellow", "blue"))).toBe(false);
    // One mismatch settles "all" as false, so the negation already holds.
    expect(chainVerdict(example, marks("blue", "blue", null))).toBe(true);
    expect(chainVerdict(example, marks("blue", "yellow", null))).toBeUndefined();
    const any: ChainClue = { ...example, join: "any", negate: false };
    expect(chainVerdict(any, marks("blue", "yellow", null))).toBe(true);
    expect(chainVerdict(any, marks("blue", "blue", null))).toBeUndefined();
    expect(chainVerdict({ ...any, negate: true }, marks("blue", "blue", null))).toBeUndefined();
    expect(chainVerdict(example, marks(null, null, null))).toBeUndefined();
  });
});

describe("path condition examples", () => {
  it("cover version 9 in every mode with each status, and borders mode without conditions", () => {
    expect(chains.every((entry) => entry.puzzle.version === 9)).toBe(true);
    expect(new Set(chains.map((entry) => entry.puzzle.answerMode))).toEqual(new Set(["colors", "borders", "both"]));
    expect(new Set(chains.map((entry) => entry.status))).toEqual(new Set(["none", "unique", "multiple"]));
    for (const entry of chains) {
      if (entry.puzzle.answerMode === "borders") expect(chainsOf(entry.puzzle)).toEqual([]);
    }
    expect(new Set(chains.map((entry) => entry.name)).size).toBe(chains.length);
  });

  it.each(chains.map((entry) => [entry.name, entry] as const))(
    "%s has the expected status by independent enumeration",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      const answers = enumerateAnswers(puzzle);
      expect(statusOf(answers)).toBe(entry.status);
      // Assigning one cell at a time and pruning settled conditions finds exactly the same colorings.
      if (answerModeOf(puzzle) === "colors" && activeCells(puzzle).length <= 16) {
        expect(keys(searchColorings(puzzle))).toEqual(keys(answers));
        expect(keys(enumerateAnswers(puzzle, "all"))).toEqual(keys(answers));
      }
    },
  );

  it("count the issue's three-cell colorings for each join and negation", () => {
    expect(
      [
        "Row of three, both steps change",
        "Row of three, not both steps change",
        "Row of three, at least one step changes",
        "Row of three, no step changes",
      ].map(count),
    ).toEqual([2, 6, 6, 2]);
    expect(blueCells(enumerateAnswers(chainsExample("Row of three, two separately negated changes")))).toEqual([[0, 1, 2], []]);
    const example = keys(enumerateAnswers(chainsExample("Row of three, not both steps change")));
    expect(example).toContainEqual(JSON.stringify({ colors: [[0, "blue"], [1, "yellow"], [2, "yellow"]], edges: [] }));
    expect(example).not.toContainEqual(JSON.stringify({ colors: [[0, "blue"], [1, "yellow"], [2, "blue"]], edges: [] }));
  });

  it("count the issue's crossing answers as each clue is removed or the first requirement changes", () => {
    expect(blueCells(enumerateAnswers(chainsExample("Crossing conditions")))).toEqual([[0, 3, 4]]);
    expect(
      [
        "Crossing conditions without A1 blue",
        "Crossing conditions without the row 1 count",
        "Crossing conditions without the row 2 count",
        "Crossing conditions without the first path",
        "Crossing conditions without the second path",
      ].map(count),
    ).toEqual([7, 8, 4, 2, 2]);
    expect(
      [
        "Crossing conditions with the first path required whole",
        "Crossing conditions",
        "Crossing conditions with at least one step of the first path",
        "Crossing conditions with no step of the first path",
      ].map(count),
    ).toEqual([1, 1, 2, 0]);
    expect(blueCells(enumerateAnswers(chainsExample("Crossing conditions with the first path required whole")))).toEqual([[0, 4, 5]]);
  });

  it("change the crossing answer when cells alone reverse, and keep it when the steps reverse too", () => {
    const want = enumerateAnswers(chainsExample("Crossing conditions"));
    expect(count("Crossing conditions with the first path's cells reversed")).toBe(2);
    expect(count("Crossing conditions with the second path's cells reversed")).toBe(2);
    for (const name of [
      "Crossing conditions with the first path reversed",
      "Crossing conditions with the second path reversed",
      "Crossing conditions listed in reverse",
      "Crossing conditions with dashed paths",
    ]) {
      expect(enumerateAnswers(chainsExample(name))).toEqual(want);
    }
    for (const name of ["Row of three, the example reversed", "Row of three, the example dashed", "Row of three, the example repeated"]) {
      expect(enumerateAnswers(chainsExample(name))).toEqual(enumerateAnswers(chainsExample("Row of three, not both steps change")));
    }
    expect(count("Row of three, both steps change and not both change")).toBe(0);
  });

  it("combine with counts, fixed colors, alternation, relations, runs and holes", () => {
    expect(blueCells(enumerateAnswers(chainsExample("Count and condition on the same cells")))).toEqual([[1]]);
    expect(count("Fixed colors settle a condition false")).toBe(0);
    expect(count("Fixed colors settle a negated condition true")).toBe(1);
    expect(count("Alternation leaves no step keeping its color")).toBe(0);
    expect(count("Alternation agrees with every step changing")).toBe(2);
    expect(count("A relation contradicts a step on its side")).toBe(0);
    expect(count("A relation agrees with a step on its side")).toBe(2);
    expect(count("A relation beside a negated condition on its side")).toBe(0);
    expect(blueCells(enumerateAnswers(chainsExample("Runs of one blue with every step changing")))).toEqual([[1]]);
    expect(count("Runs with yellow ink and a step keeping its color")).toBe(2);
    expect(count("Path around a hole")).toBe(2);
    expect(blueCells(enumerateAnswers(chainsExample("Path around a hole with A1 blue")))).toEqual([[0, 2, 4]]);
    expect(blueCells(enumerateAnswers(chainsExample("Two paths sharing a start")))).toEqual([[0]]);
  });

  it("stay separate from partitions and every border rule in both mode", () => {
    const two = enumerateAnswers(chainsExample("Both mode, one coloring and two partitions"));
    expect(two).toHaveLength(2);
    expect(new Set(two.map((answer) => JSON.stringify(answer.colors))).size).toBe(1);
    expect(new Set(two.map((answer) => JSON.stringify(answer.edges))).size).toBe(2);
    expect(count("Both mode, one coloring and one partition")).toBe(1);
    expect(blueCells(enumerateAnswers(chainsExample("Both mode, a step across a fixed border")))).toEqual([[0]]);
    expect(count("Both mode, a condition beside region size 2")).toBe(2);
    expect(count("Both mode, conditions beside an area and alternation")).toBe(0);
    expect(count("Both mode, conditions beside counts and a relation")).toBe(4);
  });

  it("settle a 64-cell path on the largest board", () => {
    const snake = chainsOf(chainsExample("Eight by eight, a 64-cell snake matching every step"))[0]!;
    expect(snake.cells).toHaveLength(64);
    expect(snake.steps).toHaveLength(63);
    const [answer] = enumerateAnswers(chainsExample("Eight by eight, a 64-cell snake matching every step"));
    expect(blueCells([answer!])[0]).toHaveLength(56);
    expect(count("Eight by eight, a 64-cell snake failing at least one step")).toBe(255);
    expect(enumerateAnswers(chainsExample("Eight by eight, a 64-cell snake matching none of the opposite steps"))).toEqual([answer]);
    expect(count("Eight by eight, a 64-cell snake with no step changing")).toBe(0);
  });

  it("include version 9 check answers of every verdict", () => {
    const v9 = checks.filter((entry) => typeof entry.puzzle !== "string" && entry.puzzle.version === 9);
    expect(new Set(v9.map((entry) => entry.status))).toEqual(new Set(["valid", "invalid", "error"]));
  });
});

describe("path condition messages and types", () => {
  it("preserves version 9 path conditions in requests", () => {
    const puzzle = chainsExample("Crossing conditions");
    const decoded = decodeRequest({ op: "solve", puzzle });
    expect(decoded).toEqual({ op: "solve", puzzle });
    expect(chainsOf(colorPuzzle(decoded.puzzle))[0]).not.toBe(puzzle.chains[0]);
    expect(() => decodeRequest({ op: "solve", puzzle: { ...puzzle, version: 8 } })).toThrow(/chains/);
    const { chains: _omitted, ...withoutChains } = puzzle;
    expect(() => decodeRequest({ op: "solve", puzzle: withoutChains })).toThrow(/chains/);
  });

  it("describe chains as a required field of version 9 only", () => {
    expectTypeOf<ChainClue>().toEqualTypeOf<{
      cells: number[];
      steps: Relation[];
      join: "all" | "any";
      negate: boolean;
      display: "solid" | "dashed";
    }>();
    expectTypeOf<ChainJoin>().toEqualTypeOf<"all" | "any">();
    expectTypeOf<ChainDisplay>().toEqualTypeOf<"solid" | "dashed">();
    expectTypeOf<PuzzleV9["chains"]>().toEqualTypeOf<ChainClue[]>();
    expectTypeOf<PuzzleV9["counts"]>().toEqualTypeOf<PuzzleV8["counts"]>();
    expectTypeOf<PuzzleV9["rules"]>().toEqualTypeOf<PuzzleV8["rules"]>();
    expectTypeOf<PuzzleV8["chains"]>().toEqualTypeOf<undefined>();
    expectTypeOf(chainsOf).returns.toEqualTypeOf<ChainClue[]>();

    const v8 = decodePuzzle(counts[0]!.puzzle) as PuzzleV8;
    // @ts-expect-error A version 8 puzzle cannot carry path conditions.
    const chainedV8: PuzzleV8 = { ...v8, chains: [] };
    // @ts-expect-error A version 9 puzzle requires path conditions, even if there are none.
    const unchained: PuzzleV9 = { ...v8, version: 9 };
    const v9: PuzzleV9 = {
      ...v8,
      version: 9,
      chains: [{ cells: [0, 1], steps: ["same"], join: "any", negate: true, display: "dashed" }],
    };
    expect([chainedV8, unchained, v9]).toHaveLength(3);
  });
});
