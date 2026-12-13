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
  relationsOf,
} from "../src/index.ts";
import type { AnswerMode, Puzzle, PuzzleV1, PuzzleV2, RelationClue } from "../src/index.ts";
import { enumerateAnswers, statusOf } from "./enumerate.ts";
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
} from "./fixtures.ts";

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
      "Unsupported puzzle version 99: this version of Logic Grids reads puzzle versions 1 and 2",
    );
    expect(messageFor("version 2 written as a string")).toMatch(/^Unsupported puzzle version "2"/);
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

  it("give each version 2 valid or invalid check answer the expected verdict", () => {
    const cases = checks.filter(
      (entry) => typeof entry.puzzle !== "string" && entry.puzzle.version === 2 && entry.status !== "error",
    );
    expect(cases.length).toBeGreaterThan(0);
    for (const entry of cases) {
      const answers = enumerateAnswers(decodePuzzle(entry.puzzle));
      expect(answers.some((answer) => JSON.stringify(answer) === JSON.stringify(entry.answer))).toBe(
        entry.status === "valid",
      );
    }
  });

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
    expectTypeOf<Puzzle>().toEqualTypeOf<PuzzleV1 | PuzzleV2>();
    expectTypeOf<PuzzleV1["answerMode"]>().toEqualTypeOf<undefined>();
    expectTypeOf<PuzzleV2["answerMode"]>().toEqualTypeOf<AnswerMode>();
    expectTypeOf<PuzzleV2["relations"]>().toEqualTypeOf<RelationClue[]>();
    expectTypeOf<RelationClue>().toEqualTypeOf<[a: number, b: number, relation: "same" | "different"]>();

    const v1: PuzzleV1 = decodePuzzle(readFixture("unique.json")) as PuzzleV1;
    // @ts-expect-error A version 1 puzzle cannot carry an answer mode.
    const mixed: PuzzleV1 = { ...v1, answerMode: "both" };
    // @ts-expect-error A version 2 puzzle requires relations.
    const partial: PuzzleV2 = { ...v1, version: 2, answerMode: "colors" };
    expect([mixed, partial]).toHaveLength(2);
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
