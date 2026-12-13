import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  decodeDigitPuzzle,
  decodeResponse,
  digitShadingOf,
  HINTS_UNAVAILABLE_WITH_SHADING,
  type Answer,
  type DigitPuzzle,
  type DigitPuzzleV13,
  type Request,
  type Response,
} from "../src/index.ts";
import { instantiateEngine, type WasmEngine } from "../src/wasm.ts";
import { answerOf, answerText, solveByCells } from "./enumerate-digits.ts";
import { linkedAnswers, shadedCells, shadingByRows, solvesShading } from "./enumerate-shading.ts";
import { digitCase, digitChecks, digitRunCases, repoRoot, sortSolutions } from "./fixtures.ts";

const wasmPath = join(repoRoot, "target", "wasm32-unknown-unknown", "release", "puzzle_wasm.wasm");

let engine: WasmEngine;

beforeAll(async () => {
  if (!existsSync(wasmPath)) {
    throw new Error(`${wasmPath} is missing. Build it with "npm run build:wasm".`);
  }
  engine = await instantiateEngine(readFileSync(wasmPath));
});

const call = (request: Request | Record<string, unknown>): Response =>
  decodeResponse(JSON.parse(engine.call(JSON.stringify(request))));

const solutionsOf = (response: Response): Answer[] => {
  if (!("solutions" in response)) throw new Error(`Unexpected response ${JSON.stringify(response)}`);
  return response.solutions;
};

const puzzleOf = (name: string): DigitPuzzle => decodeDigitPuzzle(digitCase(name).puzzle);

const independent = (puzzle: DigitPuzzle): boolean => digitShadingOf(puzzle)?.digits === null;

/**
 * Every returned answer is distinct, has the shape its puzzle needs, solves every rule on the same
 * candidate by the independent reference, and passes the engine's own check.
 */
function expectGenuine(puzzle: DigitPuzzle, solutions: Answer[]): void {
  const keys = solutions.map((answer) => JSON.stringify(answer));
  expect(new Set(keys).size).toBe(keys.length);
  for (const answer of solutions) {
    answerText(puzzle, answer);
    if (independent(puzzle)) {
      expect(Array.isArray(answer.shaded)).toBe(true);
      expect(answer.shaded).toEqual([...answer.shaded!].sort((a, b) => a - b));
    } else {
      expect(answer.shaded).toBeUndefined();
    }
    expect(answer.tiles).toBeUndefined();
    expect(solvesShading(puzzle, answer), JSON.stringify(answer)).toBe(true);
    expect(call({ op: "check", puzzle, answer })).toEqual({ status: "valid" });
  }
}

const EVEN_PICTURE = "1243431221343421";

describe("WebAssembly engine against the shading fixtures", () => {
  it.each(digitRunCases.map((entry) => [entry.name, entry] as const))(
    "solves %s as expected",
    (_name, entry) => {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      const response = call({ op: "solve", puzzle });
      expect(response.status).toBe(entry.status);
      expectGenuine(puzzle, solutionsOf(response));
    },
    30_000,
  );

  it("returns the issue's linked answer, and the other unique one with column D as 1 1", () => {
    expect(call({ op: "solve", puzzle: puzzleOf("Even picture") })).toEqual({
      status: "unique",
      solutions: [answerOf(EVEN_PICTURE)],
    });
    expect(call({ op: "solve", puzzle: puzzleOf("Even picture with column D as 1 1") })).toEqual({
      status: "unique",
      solutions: [answerOf("1342421321343421")],
    });
    expect(call({ op: "solve", puzzle: puzzleOf("Even picture with column D as 3") })).toEqual({
      status: "none",
      solutions: [],
    });
  });

  it("returns both answers when any one run clue is removed", () => {
    for (const name of [
      "Even picture without the row 3 clue",
      "Even picture without the row 4 clue",
      "Even picture without the column D clue",
    ]) {
      const puzzle = puzzleOf(name);
      const solutions = solutionsOf(call({ op: "solve", puzzle }));
      expect(sortSolutions(solutions), name).toEqual(sortSolutions(linkedAnswers(puzzle).map(answerOf)));
    }
  });

  it("returns shaded cells for independent shading, including an empty list", () => {
    expect(call({ op: "solve", puzzle: puzzleOf("Four corners with an independent ring") })).toEqual({
      status: "unique",
      solutions: [{ ...answerOf("1234341241232341"), shaded: shadedCells("1111100110011111") }],
    });
    expect(call({ op: "solve", puzzle: puzzleOf("Four corners, every line explicitly unshaded") })).toEqual({
      status: "unique",
      solutions: [{ ...answerOf("1234341241232341"), shaded: [] }],
    });
    const frame = puzzleOf("Crossing nine with an independent frame");
    const [board] = shadingByRows(9, digitShadingOf(frame)!);
    const [grid] = solveByCells(frame, 2);
    expect(call({ op: "solve", puzzle: frame })).toEqual({
      status: "unique",
      solutions: [{ ...answerOf(grid!), shaded: shadedCells(board!) }],
    });
  });

  it("finds two genuine answers to the 6,144 independent pairs", () => {
    const puzzle = puzzleOf("Even picture with shading chosen independently");
    const response = call({ op: "solve", puzzle });
    expect(response.status).toBe("multiple");
    expect(solutionsOf(response)).toHaveLength(2);
    expectGenuine(puzzle, solutionsOf(response));
  });

  it("reports blank 9 by 9 boards with shading and a tiny budget as inconclusive", () => {
    const blank = (shading: DigitPuzzleV13["rules"]["shading"]): DigitPuzzleV13 => ({
      version: 13,
      title: "Blank",
      width: 9,
      height: 9,
      givens: [],
      rules: { boxes: { width: 3, height: 3 }, groups: [], shading },
    });
    const clues = { rows: Array(9).fill([1, 1]), columns: Array(9).fill(null), digits: [1, 9] };
    for (const puzzle of [blank(clues), blank({ ...clues, digits: null }), blank(null)]) {
      const response = call({ op: "solve", puzzle, limit: 1 });
      expect(response.status, JSON.stringify(puzzle.rules.shading)).toBe("inconclusive");
      expect(solutionsOf(response).length).toBeLessThanOrEqual(1);
      expectGenuine(puzzle, solutionsOf(response));
    }
  });

  it("never lets a budget change a conclusion with shading", () => {
    for (const entry of digitRunCases) {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      for (const limit of [1, 10, 1000]) {
        const response = call({ op: "solve", puzzle, limit });
        expect(["inconclusive", entry.status], `${entry.name} with ${limit}`).toContain(response.status);
        const solutions = solutionsOf(response);
        if (response.status === "inconclusive") expect(solutions.length).toBeLessThanOrEqual(1);
        expectGenuine(puzzle, solutions);
      }
    }
  }, 120_000);

  it.each(
    digitChecks.filter((entry) => entry.puzzle.version === 13).map((entry) => [entry.name, entry] as const),
  )("checks %s", (_name, entry) => {
    const response = call({ op: "check", puzzle: entry.puzzle, answer: entry.answer });
    expect(response.status).toBe(entry.status);
    if (response.status !== "valid") expect((response as { message: string }).message.length).toBeGreaterThan(0);
  });

  it("refuses hints on grids with run clues with the shared message", () => {
    for (const name of ["Even picture", "Four corners with an independent ring"]) {
      expect(call({ op: "hint", puzzle: puzzleOf(name), entries: [] }), name).toEqual({
        status: "error",
        message: HINTS_UNAVAILABLE_WITH_SHADING,
      });
    }
    // Without shading, version 13 gets the version 12 hint search; this board has 12 completions.
    const plain = call({ op: "hint", puzzle: puzzleOf("Even picture without shading"), entries: [] });
    expect(plain.status).not.toBe("error");
    const forced = call({
      op: "hint",
      puzzle: puzzleOf("Even picture without shading"),
      entries: [...answerOf(EVEN_PICTURE).digits!.filter(([cell]) => ![0, 2, 6, 15].includes(cell))],
    });
    expect(forced).toMatchObject({ status: "hint", cell: 15, digit: 1 });
  });
});
