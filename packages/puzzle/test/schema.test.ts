import { describe, expect, expectTypeOf, it } from "vitest";
import {
  activeCells,
  answerModeOf,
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
} from "../src/index.ts";
import type {
  AnswerMode,
  Puzzle,
  PuzzleV1,
  PuzzleV2,
  PuzzleV3,
  RegionShape,
  RelationClue,
} from "../src/index.ts";
import { enumerateAnswers, enumerateTilings, orientationsOf, statusOf } from "./enumerate.ts";
import {
  accepted,
  checkPuzzle,
  checks,
  expected,
  malformed,
  modes,
  puzzleFiles,
  readFixture,
  readFixtureText,
  shapes,
} from "./fixtures.ts";

function shapeExample(name: string): PuzzleV3 {
  const entry = shapes.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No shape example named ${name}`);
  const puzzle = decodePuzzle(entry.puzzle);
  if (puzzle.version !== 3) throw new Error(`Expected version 3 for ${name}`);
  return puzzle;
}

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

  it("makes version 3 the version for new puzzles", () => {
    expect(PUZZLE_VERSIONS).toEqual([1, 2, 3]);
    expect(PUZZLE_VERSION).toBe(3);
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
      "Unsupported puzzle version 99: this version of Logic Grids reads puzzle versions 1, 2 and 3",
    );
    expect(messageFor("version 2 written as a string")).toMatch(/^Unsupported puzzle version "2"/);
    expect(messageFor("version 3 written as a string")).toMatch(/^Unsupported puzzle version "3"/);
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

  it("include version 3 check answers", () => {
    expect(verdictCases.some((entry) => (entry.puzzle as Puzzle).version === 3)).toBe(true);
  });

  it.each(verdictCases.map((entry) => [entry.name, entry] as const))(
    "give the version 2 or 3 check answer %s the expected verdict",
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
    expectTypeOf<Puzzle>().toEqualTypeOf<PuzzleV1 | PuzzleV2 | PuzzleV3>();
    expectTypeOf<PuzzleV2["rules"]["regionShape"]>().toEqualTypeOf<undefined>();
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
    expect([mixed, partial, shapedV2, unshaped]).toHaveLength(4);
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
    expect(decoded.puzzle.relations?.[0]).not.toBe(puzzle.relations?.[0]);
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

  it("decodes requests and responses", () => {
    const puzzle = readFixture("unique.json");
    expect(decodeRequest({ op: "solve", puzzle, limit: 10 })).toMatchObject({ limit: 10 });
    expect(() => decodeRequest({ op: "solve", puzzle, limit: 0 })).toThrow(/node budget/);
    expect(() => decodeRequest({ op: "explain", puzzle })).toThrow(/Invalid engine request/);
    for (const entry of checks.filter((check) => check.name !== "answer with an unknown field")) {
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
