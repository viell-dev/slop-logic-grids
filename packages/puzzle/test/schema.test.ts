import { describe, expect, it } from "vitest";
import {
  activeCells,
  decodeAnswer,
  decodePuzzle,
  decodeRequest,
  decodeResponse,
  formatPuzzle,
  internalEdges,
} from "../src/index.ts";
import {
  accepted,
  checkPuzzle,
  checks,
  expected,
  malformed,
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

  it("names the unsupported version", () => {
    expect(messageFor("unsupported version")).toMatch(/version 2.*version 1/);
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
