import { describe, expect, expectTypeOf, it } from "vitest";
import {
  activeCells,
  answerModeOf,
  areasOf,
  decodePuzzle,
  decodeRequest,
  differencesOf,
  formatPuzzle,
  MAX_DIFFERENCE,
  regionShapeOf,
  relationsOf,
  runsOf,
} from "../src/index.ts";
import type { DifferenceClue, Puzzle, PuzzleV5, PuzzleV6 } from "../src/index.ts";
import { enumerateAnswers, enumerateTilings, statusOf } from "./enumerate.ts";
import {
  accepted,
  areas,
  colorPuzzle,
  differences,
  malformed,
  modes,
  puzzleFiles,
  readFixture,
  runs,
  shapes,
} from "./fixtures.ts";

function differencesExample(name: string): PuzzleV6 {
  const entry = differences.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No size difference example named ${name}`);
  const puzzle = decodePuzzle(entry.puzzle);
  if (puzzle.version !== 6) throw new Error(`Expected version 6 for ${name}`);
  return puzzle;
}

const RING = "Ring, A1-B1 is 0, C1-C2 is 1 and A2-A3 is 2";
const RING_REVERSED = "Ring, the same three differences listed in reverse";
const EVERYTHING = "version 6 with both answer kinds, every older rule, runs, areas and differences";

/** Every example puzzle and file of versions 1 to 5. */
const olderPuzzles = (): Puzzle[] => [
  ...puzzleFiles.map((name) => decodePuzzle(readFixture(name))),
  ...[...modes, ...shapes, ...runs, ...areas].map((entry) => decodePuzzle(entry.puzzle)),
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

const count = (name: string): number => enumerateAnswers(differencesExample(name)).length;

describe("size difference files", () => {
  it.each(differences.map((entry) => [entry.name, entry.puzzle] as const))(
    "decodes version 6 example %s and round-trips it through the canonical text",
    (_name, input) => {
      const puzzle = decodePuzzle(input);
      expect(puzzle).toEqual(input);
      const text = formatPuzzle(puzzle);
      expect(JSON.parse(text)).toEqual(input);
      expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
      expect(formatPuzzle(decodePuzzle(JSON.parse(text)))).toBe(text);
    },
  );

  it("writes differences after the areas in their original order, and only in version 6", () => {
    const text = formatPuzzle(differencesExample(RING_REVERSED));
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
      "rules",
    ]);
    expect(text).toContain(
      '\n  "areas": [],\n  "differences": [\n    [3, 6, 2],\n    [2, 5, 1],\n    [0, 1, 0]\n  ],\n  "rules": {',
    );
    expect(formatPuzzle(differencesExample("Colors mode, version 6 without difference clues"))).toContain(
      '\n  "areas": [],\n  "differences": [],\n',
    );
    for (const puzzle of olderPuzzles()) expect(formatPuzzle(puzzle)).not.toContain("differences");
  });

  it("keeps the version 5 layout and adds only the differences line in version 6", () => {
    for (const entry of areas) {
      const v5 = decodePuzzle(entry.puzzle) as PuzzleV5;
      const v6: PuzzleV6 = { ...v5, version: 6, differences: [] };
      const v5Text = formatPuzzle(v5);
      expect(formatPuzzle(v6)).toBe(
        v5Text
          .replace('"version": 5,', '"version": 6,')
          .replace(/\n {2}"rules": /, '\n  "differences": [],\n  "rules": '),
      );
    }
  });

  it("reads the size differences of every version", () => {
    for (const puzzle of olderPuzzles()) expect(differencesOf(puzzle)).toEqual([]);
    expect(differencesOf(differencesExample(RING_REVERSED))).toEqual([
      [3, 6, 2],
      [2, 5, 1],
      [0, 1, 0],
    ]);
    const everything = decodePuzzle(accepted.find((entry) => entry.name === EVERYTHING)!.input);
    expect(answerModeOf(everything)).toBe("both");
    expect(relationsOf(everything)).toEqual([[0, 3, "different"]]);
    expect(regionShapeOf(everything)).not.toBeNull();
    expect(runsOf(everything)).not.toBeNull();
    expect(areasOf(everything)).toEqual([
      [5, 3],
      [0, 3],
    ]);
    expect(differencesOf(everything)).toEqual([
      [2, 5, 0],
      [0, 3, 0],
    ]);
  });

  it("returns differences that do not share arrays with the input", () => {
    const ring = differencesExample(RING);
    const copy = differencesOf(decodePuzzle(ring));
    expect(copy).toEqual(ring.differences);
    expect(copy).not.toBe(ring.differences);
    expect(copy[0]).not.toBe(ring.differences[0]);
  });

  it("accepts every difference from 0 to 63, whatever the board", () => {
    expect(MAX_DIFFERENCE).toBe(63);
    const pair = differencesExample("Pair, zero alone");
    for (const difference of [0, 1, 7, 63]) {
      expect(differencesOf(decodePuzzle({ ...pair, differences: [[0, 1, difference]] }))).toEqual([
        [0, 1, difference],
      ]);
    }
  });
});

describe("malformed size differences", () => {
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

  it("requires differences in version 6 only", () => {
    expect(messageFor("version 6 without differences")).toContain("- differences: Missing key");
    expect(messageFor("version 6 without areas")).toContain("- areas: Missing key");
    expect(messageFor("version 6 written as a string")).toMatch(/^Unsupported puzzle version "6"/);
    for (const version of [1, 2, 3, 4, 5]) {
      expect(messageFor(`version ${version} with differences`)).toContain(
        "- differences: Expected no excess property",
      );
    }
    for (const name of ["colors mode with a difference clue", "colors mode with a zero difference clue"]) {
      expect(messageFor(name)).toBe(
        "Invalid puzzle:\n- differences: A colors-only puzzle has no regions, so it cannot have size difference clues",
      );
    }
  });

  it("locates size difference problems", () => {
    for (const name of ["differences as an object", "differences null"]) {
      expect(messageFor(name)).toContain("- differences: Expected array");
    }
    expect(messageFor("difference clue as a bare number")).toContain("- differences[0]: Expected array");
    expect(messageFor("difference clue without a difference")).toContain("- differences[0][2]: Missing key");
    expect(messageFor("difference clue with a fourth entry")).toContain(
      "- differences[0][3]: Expected no excess property",
    );
    for (const name of ["difference of 64", "negative difference"]) {
      expect(messageFor(name)).toContain("- differences[0][2]: Expected an integer from 0 to 63");
    }
    expect(messageFor("fractional difference")).toContain("- differences[0][2]: Expected an integer");
    for (const name of ["difference as a string", "difference null", "difference written as a relation"]) {
      expect(messageFor(name)).toContain("- differences[0][2]: Expected number");
    }
    expect(messageFor("negative difference cell")).toContain("- differences[0][0]: Expected a cell ID");
    expect(messageFor("difference outside the board")).toContain(
      "- differences[0]: Cell 2 is outside the board (0 to 1)",
    );
    expect(messageFor("difference beside a hole")).toContain("- differences[0]: Cell 1 is a hole");
    expect(messageFor("difference with the higher cell first")).toContain(
      "- differences[0]: Difference 1-0 must list the lower cell ID first, as 0-1",
    );
    expect(messageFor("difference between cells that do not share a side")).toContain(
      "- differences[0]: Cells 0 and 2 do not share a side",
    );
    expect(messageFor("difference that wraps to the next row")).toContain(
      "- differences[0]: Cells 1 and 2 do not share a side",
    );
    expect(messageFor("one side given two differences")).toContain(
      "- differences[2]: Difference 0-1 has more than one clue",
    );
    expect(messageFor("one side given the same difference twice")).toContain(
      "- differences[1]: Difference 0-1 has more than one clue",
    );
  });

  it("keep edge, relation and difference clues on one side independent", () => {
    const overlap = accepted.find(
      (entry) => entry.name === "version 6 with an edge, a relation and a difference on one side",
    )!;
    const puzzle = decodePuzzle(overlap.input);
    expect(puzzle.edges).toEqual([[0, 1, "border"]]);
    expect(relationsOf(puzzle)).toEqual([[0, 1, "same"]]);
    expect(differencesOf(puzzle)).toEqual([[0, 1, 0]]);
  });
});

describe("size difference examples", () => {
  it("cover version 6 in borders and both modes with each status, and colors mode without differences", () => {
    expect(differences.every((entry) => entry.puzzle.version === 6)).toBe(true);
    expect(new Set(differences.map((entry) => entry.puzzle.answerMode))).toEqual(
      new Set(["colors", "borders", "both"]),
    );
    expect(new Set(differences.map((entry) => entry.status))).toEqual(new Set(["none", "unique", "multiple"]));
    for (const entry of differences) {
      if (entry.puzzle.answerMode === "colors") expect(differencesOf(entry.puzzle)).toEqual([]);
    }
    expect(new Set(differences.map((entry) => entry.name)).size).toBe(differences.length);
  });

  it.each(differences.map((entry) => [entry.name, entry] as const))(
    "%s has the expected status by independent enumeration",
    (_name, entry) => {
      const puzzle = decodePuzzle(entry.puzzle);
      const answers = enumerateAnswers(puzzle);
      expect(statusOf(answers)).toBe(entry.status);
      if (answerModeOf(puzzle) === "borders") {
        // Tiling with regions and then comparing the clued regions finds exactly the same answers.
        const key = (list: typeof answers): string[] => list.map((answer) => JSON.stringify(answer)).sort();
        expect(key(enumerateTilings(puzzle))).toEqual(key(answers));
      }
    },
  );

  it("give the issue's pair two answers for a zero, one with either fixed side, and none for a one", () => {
    expect(partitions(differencesExample("Pair, zero alone"))).toEqual([[[0, 1]], [[0], [1]]]);
    expect(partitions(differencesExample("Pair, zero with a fixed border"))).toEqual([[[0], [1]]]);
    expect(partitions(differencesExample("Pair, zero with a fixed open side"))).toEqual([[[0, 1]]]);
    for (const name of [
      "Pair, one alone",
      "Pair, one with a fixed open side",
      "Pair, one with a fixed border",
      "Pair, 63, too large for the board",
    ]) {
      expect(count(name)).toBe(0);
    }
  });

  it("count the issue's ring answers as each difference is removed or changed", () => {
    const counts = [
      "Ring of eight around a hole without differences",
      RING,
      RING_REVERSED,
      "Ring without A1-B1",
      "Ring without C1-C2",
      "Ring without A2-A3",
      "Ring, A2-A3 changed to 3",
      "Ring, A2-A3 changed to 4",
      "Ring, the three differences with A1-B1 fixed to a border",
    ].map(count);
    expect(counts).toEqual([248, 1, 1, 2, 19, 23, 2, 0, 0]);

    // A1, B1 and A2; C2 and C3; then C1, A3 and B3 alone.
    const unique = [[0, 1, 3], [2], [5, 8], [6], [7]];
    expect(partitions(differencesExample(RING))).toEqual([unique]);
    expect(partitions(differencesExample(RING_REVERSED))).toEqual([unique]);
    for (const name of ["Ring without A1-B1", "Ring without C1-C2", "Ring without A2-A3"]) {
      expect(partitions(differencesExample(name))).toContainEqual(unique);
    }
  });

  it("find the ring's unique partition with paint as well as borders", () => {
    const painted = differencesExample("Both mode ring, the three differences with alternation and A1 blue");
    const [answer] = enumerateAnswers(painted);
    expect(enumerateAnswers(painted)).toHaveLength(1);
    expect(regionsOf(painted, answer!.edges)).toEqual([[0, 1, 3], [2], [5, 8], [6], [7]]);
    // Without the fixed color, the two alternating colorings share that one partition.
    const both = enumerateAnswers(differencesExample("Both mode ring, the three differences with alternation"));
    expect(both).toHaveLength(2);
    expect(new Set(both.map((candidate) => JSON.stringify(candidate.edges))).size).toBe(1);
  });

  it("count the issue's three by two answers for differences 0 to 4 across A1-A2", () => {
    const names = [0, 1, 2, 3, 4].map((value) => `Three by two, B1 is 1 and A1-A2 differs by ${value}`);
    expect(names.map(count)).toEqual([12, 2, 1, 1, 0]);
    // For 2, A2, B2 and C2 form one region below three singletons.
    expect(partitions(differencesExample(names[2]!))).toEqual([[[0], [1], [2], [3, 4, 5]]]);
  });

  it("compare a region completed before the other one starts, and anchors reached late", () => {
    expect(partitions(differencesExample("Row of four, A1-B1 differs by 2: A1 completes before B1 starts"))).toEqual([
      [[0], [1, 2, 3]],
    ]);
    expect(partitions(differencesExample("Row of five, late anchor: only D1-E1 differs by 3"))).toEqual([
      [[0, 1, 2, 3], [4]],
    ]);
    expect(count("Row of five, late anchor D1-E1 differs by 3 with B1-C1 forced to a border")).toBe(0);
  });

  it("apply every difference around a cycle of sides", () => {
    expect(count("Two by two cycle, every side differs by 0")).toBe(4);
    expect(count("Two by two cycle, every side differs by 1")).toBe(0);
    expect(count("Two by two cycle, three sides differ by 0 and one by 2")).toBe(0);
    expect(count("Two by two cycle, two opposite sides differ by 2")).toBe(0);
    expect(partitions(differencesExample("Two by two cycle, the sides around B1 differ by 2 and the rest by 0"))).toEqual([
      [[0, 2, 3], [1]],
    ]);
    // A domino across the top or the bottom, beside two singletons.
    expect(partitions(differencesExample("Two by two cycle, A1-B1 and A2-B2 at 0, A1-A2 and B1-B2 at 1"))).toEqual(
      expect.arrayContaining([
        [[0, 1], [2], [3]],
        [[0], [1], [2, 3]],
      ]),
    );
    expect(count("Two by two cycle, A1-B1 and A2-B2 at 0, A1-A2 and B1-B2 at 1")).toBe(2);
  });

  it("combine with area, region size and shape rules", () => {
    expect(partitions(differencesExample("Row of four, A1 is 1 beside an A1-B1 difference of 2"))).toEqual([
      [[0], [1, 2, 3]],
    ]);
    expect(count("Row of four, A1 is 2 conflicts with an A1-B1 difference of 2")).toBe(0);
    expect(partitions(differencesExample("Row of four, region size 2 with B1-C1 at 0"))).toEqual([[[0, 1], [2, 3]]]);
    expect(count("Row of four, region size 2 with B1-C1 at 1")).toBe(0);
    expect(count("Three by two, L shape with A1-A2 at 0")).toBe(2);
    expect(count("Three by two, L shape with A1-A2 at 0 and A1-B1 open")).toBe(1);
    expect(count("Three by two, L shape with A1-A2 at 1")).toBe(0);
  });

  it("stay separate from colors, relations, alternation and runs in both mode", () => {
    // A zero beside a different relation: one region of two colors, or two singletons.
    const zero = enumerateAnswers(differencesExample("Both mode pair, A1 blue, a zero and a different relation on one side"));
    expect(zero.map((answer) => answer.edges)).toEqual([[[0, 1, "open"]], [[0, 1, "border"]]]);
    for (const answer of zero) expect(answer.colors).toEqual([[0, "blue"], [1, "yellow"]]);
    expect(enumerateAnswers(differencesExample("Both mode pair, A1 blue, a fixed border, a same relation and a zero on one side"))).toEqual([
      { colors: [[0, "blue"], [1, "blue"]], edges: [[0, 1, "border"]] },
    ]);
    expect(count("Both mode pair, a fixed open side, a same relation and a one on one side")).toBe(0);
    // The difference fixes the borders and the run clue leaves three colorings; the fixed color picks one.
    expect(count("Both mode, row of four, A1-B1 differs by 2 with runs and no fixed color")).toBe(3);
    expect(enumerateAnswers(differencesExample("Both mode, row of four, A1-B1 differs by 2 with runs and A1 blue"))).toEqual([
      {
        colors: [[0, "blue"], [1, "blue"], [2, "yellow"], [3, "yellow"]],
        edges: [[0, 1, "border"], [1, 2, "open"], [2, 3, "open"]],
      },
    ]);
    expect(count("Both mode, row of four, A1 blue, runs, A1-B1 differs by 2 and B1-C1 same color")).toBe(0);
  });
});

describe("size difference messages and types", () => {
  it("preserves version 6 differences in requests", () => {
    const puzzle = differencesExample(RING_REVERSED);
    const decoded = decodeRequest({ op: "solve", puzzle });
    expect(decoded).toEqual({ op: "solve", puzzle });
    expect(differencesOf(colorPuzzle(decoded.puzzle))[0]).not.toBe(puzzle.differences[0]);
    expect(() => decodeRequest({ op: "solve", puzzle: { ...puzzle, version: 5 } })).toThrow(/differences/);
  });

  it("describe differences as a required field of version 6 only", () => {
    expectTypeOf<DifferenceClue>().toEqualTypeOf<[a: number, b: number, difference: number]>();
    expectTypeOf<PuzzleV6["differences"]>().toEqualTypeOf<DifferenceClue[]>();
    expectTypeOf<PuzzleV6["areas"]>().toEqualTypeOf<PuzzleV5["areas"]>();
    expectTypeOf<PuzzleV6["rules"]>().toEqualTypeOf<PuzzleV5["rules"]>();
    expectTypeOf<PuzzleV5["differences"]>().toEqualTypeOf<undefined>();
    expectTypeOf(differencesOf).returns.toEqualTypeOf<DifferenceClue[]>();

    const v5 = decodePuzzle(areas[0]!.puzzle) as PuzzleV5;
    // @ts-expect-error A version 5 puzzle cannot carry size differences.
    const markedV5: PuzzleV5 = { ...v5, differences: [] };
    // @ts-expect-error A version 6 puzzle requires size differences, even if there are none.
    const unmarked: PuzzleV6 = { ...v5, version: 6 };
    const v6: PuzzleV6 = { ...v5, version: 6, differences: [[0, 1, 0]] };
    expect([markedV5, unmarked, v6]).toHaveLength(3);
  });
});
