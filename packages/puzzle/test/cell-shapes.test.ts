import { describe, expect, expectTypeOf, it } from "vitest";
import {
  activeCells,
  answerModeOf,
  areasOf,
  decodePuzzle,
  decodeRequest,
  differencesOf,
  formatPuzzle,
  PUZZLE_VERSION,
  regionShapeOf,
  relationsOf,
  runsOf,
  shapesOf,
} from "../src/index.ts";
import type { Puzzle, PuzzleV6, PuzzleV7, RegionShape, ShapeClue } from "../src/index.ts";
import { enumerateAnswers, enumerateTilings, orientationsOf, statusOf } from "./enumerate.ts";
import {
  accepted,
  areas,
  cellShapes,
  checks,
  colorPuzzle,
  differences,
  malformed,
  modes,
  puzzleFiles,
  readFixture,
  runs,
  shapes,
} from "./fixtures.ts";

function cellShapesExample(name: string): PuzzleV7 {
  const entry = cellShapes.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No shape clue example named ${name}`);
  const puzzle = decodePuzzle(entry.puzzle);
  if (puzzle.version !== 7) throw new Error(`Expected version 7 for ${name}`);
  return puzzle;
}

const RING_LS = "Ring, L at A1 and C2";
const RING_LS_REVERSED = "Ring, L at C2 and A1 listed in reverse";
const EVERYTHING = "version 7 with both answer kinds, every older rule, runs, areas, differences and shapes";

/** Every example puzzle and file of versions 1 to 6. */
const olderPuzzles = (): Puzzle[] => [
  ...puzzleFiles.map((name) => decodePuzzle(readFixture(name))),
  ...[...modes, ...shapes, ...runs, ...areas, ...differences].map((entry) => decodePuzzle(entry.puzzle)),
];

/** The regions of an answer as sorted cell lists, sorted by their first cell. */
function regionsOf(puzzle: Puzzle, edges: ReadonlyArray<readonly [number, number, string]>): number[][] {
  const parent = new Map(activeCells(puzzle).map((cell) => [cell, cell]));
  const find = (cell: number): number => (parent.get(cell) === cell ? cell : find(parent.get(cell)!));
  for (const [a, b, state] of edges) if (state === "open") parent.set(find(a), find(b));
  const groups = new Map<number, number[]>();
  for (const cell of parent.keys()) groups.set(find(cell), [...(groups.get(find(cell)) ?? []), cell]);
  return [...groups.values()].map((group) => group.sort((a, b) => a - b)).sort((a, b) => a[0]! - b[0]!);
}

const partitions = (puzzle: Puzzle): number[][][] =>
  enumerateAnswers(puzzle).map((answer) => regionsOf(puzzle, answer.edges));

const count = (name: string): number => enumerateAnswers(cellShapesExample(name)).length;

const template = (cells: Array<[number, number]>): RegionShape => ({ cells, transformations: "rotations" });

describe("shape clue files", () => {
  it.each(cellShapes.map((entry) => [entry.name, entry.puzzle] as const))(
    "decodes version 7 example %s and round-trips it through the canonical text",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      const text = formatPuzzle(puzzle);
      expect(JSON.parse(text)).toEqual(input);
      expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
      expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
    },
  );

  it("writes shape clues after the differences in their original order, and only in version 7", () => {
    const text = formatPuzzle(cellShapesExample(RING_LS_REVERSED));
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
      "rules",
    ]);
    expect(text).toContain(
      '\n  "differences": [],\n  "shapes": [\n' +
        '    [5, { "cells": [[0, 0], [0, 1], [1, 1]], "transformations": "rotations" }],\n' +
        '    [0, { "cells": [[0, 0], [0, 1], [1, 1]], "transformations": "rotations" }]\n' +
        '  ],\n  "rules": {',
    );
    expect(formatPuzzle(cellShapesExample("Colors mode, version 7 without shape clues"))).toContain(
      '\n  "differences": [],\n  "shapes": [],\n',
    );
    for (const puzzle of olderPuzzles()) expect(formatPuzzle(puzzle)).not.toContain("shapes");
  });

  it("keeps template cells in their drawn order in the canonical text", () => {
    const moved = cellShapesExample("Three by two, region shape L and an L drawn elsewhere at A1");
    expect(formatPuzzle(moved)).toContain('[0, { "cells": [[6, 7], [7, 7], [7, 6]], "transformations": "rotations" }]');
  });

  it("keeps the version 6 layout and adds only the shapes line in version 7", () => {
    for (const entry of differences) {
      const v6 = decodePuzzle(entry.puzzle) as PuzzleV6;
      const v7: PuzzleV7 = { ...v6, version: 7, shapes: [] };
      expect(formatPuzzle(v7)).toBe(
        formatPuzzle(v6)
          .replace('"version": 6,', '"version": 7,')
          .replace(/\n {2}"rules": /, '\n  "shapes": [],\n  "rules": '),
      );
    }
  });

  it("reads the shape clues of every version", () => {
    for (const puzzle of olderPuzzles()) expect(shapesOf(puzzle)).toEqual([]);
    const l = template([[0, 0], [0, 1], [1, 1]]);
    expect(shapesOf(cellShapesExample(RING_LS_REVERSED))).toEqual([
      [5, l],
      [0, l],
    ]);
    const everything = decodePuzzle(accepted.find((entry) => entry.name === EVERYTHING)!.input);
    expect(answerModeOf(everything)).toBe("both");
    expect(relationsOf(everything)).toEqual([[0, 3, "different"]]);
    expect(regionShapeOf(everything)).toEqual(l);
    expect(runsOf(everything)).not.toBeNull();
    expect(areasOf(everything)).toEqual([
      [5, 3],
      [0, 3],
    ]);
    expect(differencesOf(everything)).toEqual([
      [2, 5, 0],
      [0, 3, 0],
    ]);
    expect(shapesOf(everything)).toEqual([
      [2, l],
      [0, template([[1, 0], [1, 1], [0, 1]])],
    ]);
  });

  it("returns shape clues that do not share arrays with the input", () => {
    const ring = cellShapesExample(RING_LS);
    const copy = shapesOf(decodePuzzle(ring));
    expect(copy).toEqual(ring.shapes);
    expect(copy).not.toBe(ring.shapes);
    expect(copy[0]).not.toBe(ring.shapes[0]);
    expect(copy[0]![1]).not.toBe(ring.shapes[0]![1]);
    expect(copy[0]![1].cells[0]).not.toBe(ring.shapes[0]![1].cells[0]);
  });

  it("is followed by later versions for new puzzles", () => {
    expect(PUZZLE_VERSION).toBeGreaterThan(7);
  });
});

describe("malformed shape clues", () => {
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

  it("requires shapes in version 7 only, even when there are none", () => {
    expect(messageFor("version 7 without shapes")).toContain("- shapes: Missing key");
    expect(messageFor("version 7 without differences")).toContain("- differences: Missing key");
    expect(messageFor("version 7 written as a string")).toMatch(/^Unsupported puzzle version "7"/);
    expect(messageFor("version 6 with an empty shapes list")).toBe(
      "Invalid puzzle:\n- shapes: Expected no excess property",
    );
    for (const version of [1, 2, 3, 4, 5, 6]) {
      expect(messageFor(`version ${version} with shapes`)).toContain("- shapes: Expected no excess property");
    }
    for (const name of ["colors mode with a shape clue", "colors mode with alternation and a shape clue"]) {
      expect(messageFor(name)).toBe(
        "Invalid puzzle:\n- shapes: A colors-only puzzle has no regions, so it cannot have shape clues",
      );
    }
  });

  it("locates shape clue problems", () => {
    for (const name of ["shapes as an object", "shapes null"]) expect(messageFor(name)).toContain("- shapes: Expected array");
    expect(messageFor("shape clue as a bare number")).toContain("- shapes[0]: Expected array");
    expect(messageFor("shape clue without a shape")).toContain("- shapes[0][1]: Missing key");
    for (const name of ["shape clue with a null shape", "shape clue with a bare list of template cells"]) {
      expect(messageFor(name)).toContain("- shapes[0][1]: Expected object");
    }
    expect(messageFor("shape clue with a third entry")).toContain("- shapes[0][2]: Expected no excess property");
    expect(messageFor("shape clue with the shape first")).toContain("- shapes[0][0]: Expected number");
    expect(messageFor("shape clue with a cell as a string")).toContain("- shapes[0][0]: Expected number");
    expect(messageFor("shape clue with a fractional cell")).toContain("- shapes[0][0]: Expected an integer");
    expect(messageFor("negative shape clue cell")).toContain("- shapes[0][0]: Expected a cell ID");
    expect(messageFor("shape clue outside the board")).toContain("- shapes[0][0]: Cell 2 is outside the board (0 to 1)");
    expect(messageFor("shape clue on a hole")).toContain("- shapes[0][0]: Cell 1 is a hole");
    expect(messageFor("one cell given two shape clues")).toContain("- shapes[2][0]: Cell 0 has more than one shape clue");
    expect(messageFor("one cell given the same shape clue twice")).toContain(
      "- shapes[1][0]: Cell 1 has more than one shape clue",
    );
  });

  it("checks each template like the whole-board region shape", () => {
    expect(messageFor("shape clue with an empty template")).toContain(
      "- shapes[0][1].cells: A region shape needs at least one cell",
    );
    expect(messageFor("shape clue with a template cell listed twice")).toContain(
      "- shapes[0][1].cells[2]: Shape cell [0, 0] is listed more than once",
    );
    expect(messageFor("shape clue with disconnected template cells")).toContain(
      "- shapes[0][1].cells: The shape's cells must all connect through shared sides",
    );
    expect(messageFor("shape clue with a template cell outside its grid")).toContain(
      "- shapes[0][1].cells[1][0]: Expected an integer from 0 to 7",
    );
    expect(messageFor("shape clue with a negative template cell")).toContain(
      "- shapes[0][1].cells[0][0]: Expected an integer from 0 to 7",
    );
    expect(messageFor("shape clue allowing reflections")).toContain(
      '- shapes[0][1].transformations: Expected "rotations", the only supported transformation',
    );
    expect(messageFor("shape clue without transformations")).toContain("- shapes[0][1].transformations: Missing key");
    expect(messageFor("shape clue template with an excess property")).toContain(
      "- shapes[0][1].origin: Expected no excess property",
    );
  });

  it("keeps impossible combinations editable", () => {
    for (const name of [
      "version 7 template larger than the board",
      "version 7 with conflicting shapes in one region and a mirror image kept editable",
      "version 7 largest board with a 64-cell template on its last cell",
    ]) {
      const entry = accepted.find((candidate) => candidate.name === name)!;
      expect(decodePuzzle(entry.input)).toEqual(entry.input);
    }
  });
});

describe("shape clue examples", () => {
  it("cover version 7 in borders and both modes with each status, and colors mode without shapes", () => {
    expect(cellShapes.every((entry) => entry.puzzle.version === 7)).toBe(true);
    expect(new Set(cellShapes.map((entry) => entry.puzzle.answerMode))).toEqual(new Set(["colors", "borders", "both"]));
    expect(new Set(cellShapes.map((entry) => entry.status))).toEqual(new Set(["none", "unique", "multiple"]));
    for (const entry of cellShapes) {
      if (entry.puzzle.answerMode === "colors") expect(shapesOf(entry.puzzle)).toEqual([]);
    }
    expect(new Set(cellShapes.map((entry) => entry.name)).size).toBe(cellShapes.length);
  });

  it.each(cellShapes.map((entry) => [entry.name, entry] as const))(
    "%s has the expected status by independent enumeration",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      const answers = enumerateAnswers(puzzle);
      expect(statusOf(answers)).toBe(entry.status);
      if (answerModeOf(puzzle) === "borders") {
        // Tiling with regions and then matching each clued region finds exactly the same answers.
        const key = (list: typeof answers): string[] => list.map((answer) => JSON.stringify(answer)).sort();
        expect(key(enumerateTilings(puzzle))).toEqual(key(answers));
      }
    },
  );

  it("count the issue's three by two partitions and the T clue wherever it is marked", () => {
    expect(count("Three by two without shape clues")).toBe(74);
    expect(count("Three by two, A1 is 4")).toBe(10);
    // A1, B1, C1 and B2 form the T; A2 and C2 stand alone.
    const t = [[0, 1, 2, 4], [3], [5]];
    expect(partitions(cellShapesExample("Three by two, T at A1"))).toEqual([t]);
    expect(partitions(cellShapesExample("Three by two, T at B1"))).toEqual(
      expect.arrayContaining([t, [[0], [1, 3, 4, 5], [2]]]),
    );
    expect(count("Three by two, T at B1")).toBe(2);
    expect(partitions(cellShapesExample("Three by two, T at B1 and T at A1"))).toEqual([t]);
    expect(partitions(cellShapesExample("Three by two, late anchor: only T at C2"))).toEqual([[[0], [1, 3, 4, 5], [2]]]);
  });

  it("allow quarter turns and moves of a template but never its mirror image", () => {
    // A1, B1, B2 and C2 form the S; C1 and A2 stand alone.
    const s = [[0, 1, 4, 5], [2], [3]];
    for (const name of [
      "Three by two, S at A1",
      "Three by two, S at A1 drawn upright",
      "Three by two, S at A1 drawn elsewhere on its grid",
    ]) {
      expect(partitions(cellShapesExample(name))).toEqual([s]);
    }
    expect(count("Three by two, mirrored S at A1")).toBe(0);
    const [cell, shape] = cellShapesExample("Three by two, S at A1").shapes[0]!;
    const [, mirror] = cellShapesExample("Three by two, mirrored S at A1").shapes[0]!;
    expect(cell).toBe(0);
    expect([...orientationsOf(shape)].some((key) => orientationsOf(mirror).has(key))).toBe(false);
  });

  it("count each partition once for symmetric templates", () => {
    // The square has one orientation, so C1 and C2 joined or apart give the only two answers.
    expect(partitions(cellShapesExample("Three by two, square at A1"))).toEqual(
      expect.arrayContaining([
        [[0, 1, 3, 4], [2, 5]],
        [[0, 1, 3, 4], [2], [5]],
      ]),
    );
    expect(count("Three by two, square at A1")).toBe(2);
    expect(partitions(cellShapesExample("Ring, the whole ring drawn at C3"))).toEqual([[[0, 1, 2, 3, 5, 6, 7, 8]]]);
  });

  it("require every clue in one region to match it", () => {
    expect(count("Three by two, T at A1 and S at B1 in one region")).toBe(0);
    expect(count("Three by two, squares at A1 and C2 overlap")).toBe(0);
    expect(count("Three by two, single cells at A1 and C2 with T at B1")).toBe(0);
    expect(count("Three by two, single cell at B2")).toBe(16);
  });

  it("count the issue's ring answers for each L clue", () => {
    expect(count("Ring without shape clues")).toBe(248);
    expect(count("Ring, A1 and C2 are 3")).toBe(10);
    // A1, B1 and A2 form one L, C2, B3 and C3 the other, and C1 and A3 stand alone.
    const unique = [[0, 1, 3], [2], [5, 7, 8], [6]];
    expect(partitions(cellShapesExample(RING_LS))).toEqual([unique]);
    expect(partitions(cellShapesExample(RING_LS_REVERSED))).toEqual([unique]);
    expect(count("Ring, L at A1")).toBe(16);
    expect(count("Ring, L at C2")).toBe(32);
    expect(partitions(cellShapesExample("Ring, L at A1"))).toContainEqual(unique);
    expect(partitions(cellShapesExample("Ring, L at C2"))).toContainEqual(unique);
    expect(count("Ring, L at A1 and C1")).toBe(0);
  });

  it("separate the ring's straight three answers with a difference on A2-A3", () => {
    const both = partitions(cellShapesExample("Ring, L at A1 and straight three at C2"));
    const joined = [[0, 1, 3], [2, 5, 8], [6, 7]];
    const apart = [[0, 1, 3], [2, 5, 8], [6], [7]];
    expect(both).toEqual(expect.arrayContaining([joined, apart]));
    expect(both).toHaveLength(2);
    expect(partitions(cellShapesExample("Ring, L at A1, straight three at C2 and A2-A3 differs by 1"))).toEqual([joined]);
    expect(partitions(cellShapesExample("Ring, L at A1, straight three at C2 and A2-A3 differs by 2"))).toEqual([apart]);
    expect(count("Ring, L at A1, straight three at C2 and A2-A3 differs by 0")).toBe(0);
  });

  it("count the issue's four by three answers as each clue is removed or changed", () => {
    const counts = [
      "Four by three without clues",
      "Four by three, every clue",
      "Four by three without the L at A1",
      "Four by three without the shape at D2",
      "Four by three without B3 is 3",
      "Four by three without C1-C2 differs by 1",
      "Four by three with the shape at D2 mirrored",
      "Four by three with C1-C2 differing by 3",
    ].map(count);
    expect(counts).toEqual([4612, 1, 8, 9, 2, 2, 0, 1]);
    const unique = [[0, 1, 4], [2, 3, 7, 11], [6, 9, 10], [8]];
    expect(partitions(cellShapesExample("Four by three, every clue"))).toEqual([unique]);
    const [changed] = partitions(cellShapesExample("Four by three with C1-C2 differing by 3"));
    expect(changed).not.toEqual(unique);
    for (const name of [
      "Four by three without the L at A1",
      "Four by three without the shape at D2",
      "Four by three without B3 is 3",
      "Four by three without C1-C2 differs by 1",
    ]) {
      expect(partitions(cellShapesExample(name))).toContainEqual(unique);
    }
  });

  it("combine with areas, differences, fixed sides and the region size and shape rules", () => {
    expect(count("Three by two, T at A1 and A1 is 4")).toBe(1);
    expect(count("Three by two, T at A1 and A1 is 3")).toBe(0);
    expect(count("Three by two, T at A1 and A2-B2 differs by 3")).toBe(1);
    expect(count("Three by two, T at A1 with A1-B1 a border")).toBe(0);
    expect(count("Three by two, T at A1 with B2-C2 a border")).toBe(1);
    expect(partitions(cellShapesExample("Three by two, straight three at A1 with region size 3"))).toEqual([
      [[0, 1, 2], [3, 4, 5]],
    ]);
    expect(count("Three by two, L at A1 with region size 4")).toBe(0);
    expect(count("Ring, L at A1 and C2 with region size 3, which C1 and A3 cannot meet")).toBe(0);
    expect(count("Ring, L at A1 and C2 with region size 2")).toBe(0);
    expect(count("Three by two, region shape L")).toBe(2);
    expect(count("Three by two, region shape L and an L drawn elsewhere at A1")).toBe(2);
    expect(count("Three by two, region shape L and a straight three at A1")).toBe(0);
  });

  it("place templates around holes and refuse templates too large for the board", () => {
    expect(count("Three by two, straight five at A1, too long for the board")).toBe(0);
    // With B1 missing, the L at A1 takes A2 and B2, and C1 and C2 may join or not.
    expect(partitions(cellShapesExample("Three by two, L at A1 with B1 a hole"))).toEqual(
      expect.arrayContaining([
        [[0, 3, 4], [2, 5]],
        [[0, 3, 4], [2], [5]],
      ]),
    );
    expect(count("Three by two, domino at A1 with B1 a hole")).toBe(4);
  });

  it("stay separate from colors, relations, alternation and runs in both mode", () => {
    const [alternating] = enumerateAnswers(cellShapesExample("Both mode, T at A1 with A1 blue and alternation"));
    expect(enumerateAnswers(cellShapesExample("Both mode, T at A1 with A1 blue and alternation"))).toHaveLength(1);
    expect(alternating!.colors).toEqual([[0, "blue"], [1, "yellow"], [2, "blue"], [3, "yellow"], [4, "blue"], [5, "yellow"]]);
    expect(regionsOf(cellShapesExample("Both mode, T at A1 with A1 blue and alternation"), alternating!.edges)).toEqual([
      [0, 1, 2, 4],
      [3],
      [5],
    ]);
    expect(count("Both mode, A1 blue, 4 and a T, with B1-B2 different")).toBe(1);
    // Every coloring of six cells combines with the one T through C2.
    expect(count("Both mode, T at C2 with free colors")).toBe(64);
    expect(count("Both mode, S at A1 with runs")).toBe(1);
    expect(count("Both mode, S at A1 with runs and a mirrored S at C2")).toBe(0);
  });

  it("include version 7 check answers", () => {
    const v7 = checks.filter((entry) => typeof entry.puzzle !== "string" && entry.puzzle.version === 7);
    expect(new Set(v7.map((entry) => entry.status))).toEqual(new Set(["valid", "invalid", "error"]));
  });
});

describe("shape clue messages and types", () => {
  it("preserves version 7 shape clues in requests", () => {
    const puzzle = cellShapesExample(RING_LS_REVERSED);
    const decoded = decodeRequest({ op: "solve", puzzle });
    expect(decoded).toEqual({ op: "solve", puzzle });
    expect(shapesOf(colorPuzzle(decoded.puzzle))[0]).not.toBe(puzzle.shapes[0]);
    expect(() => decodeRequest({ op: "solve", puzzle: { ...puzzle, version: 6 } })).toThrow(/shapes/);
    const { shapes: _omitted, ...withoutShapes } = puzzle;
    expect(() => decodeRequest({ op: "solve", puzzle: withoutShapes })).toThrow(/shapes/);
  });

  it("describe shapes as a required field of version 7 only", () => {
    expectTypeOf<ShapeClue>().toEqualTypeOf<[cell: number, shape: RegionShape]>();
    expectTypeOf<PuzzleV7["shapes"]>().toEqualTypeOf<ShapeClue[]>();
    expectTypeOf<PuzzleV7["differences"]>().toEqualTypeOf<PuzzleV6["differences"]>();
    expectTypeOf<PuzzleV7["areas"]>().toEqualTypeOf<PuzzleV6["areas"]>();
    expectTypeOf<PuzzleV7["rules"]>().toEqualTypeOf<PuzzleV6["rules"]>();
    expectTypeOf<PuzzleV6["shapes"]>().toEqualTypeOf<undefined>();
    expectTypeOf(shapesOf).returns.toEqualTypeOf<ShapeClue[]>();

    const v6 = decodePuzzle(differences[0]!.puzzle) as PuzzleV6;
    // @ts-expect-error A version 6 puzzle cannot carry shape clues.
    const markedV6: PuzzleV6 = { ...v6, shapes: [] };
    // @ts-expect-error A version 7 puzzle requires shape clues, even if there are none.
    const unmarked: PuzzleV7 = { ...v6, version: 7 };
    // @ts-expect-error A shape clue needs a template, not null.
    const nullShape: PuzzleV7 = { ...v6, version: 7, shapes: [[0, null]] };
    const v7: PuzzleV7 = { ...v6, version: 7, shapes: [[0, template([[0, 0]])]] };
    expect([markedV6, unmarked, nullShape, v7]).toHaveLength(4);
  });
});
