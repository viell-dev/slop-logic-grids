import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  decodeDigitPuzzle,
  decodePuzzle,
  decodeResponse,
  type Answer,
  type DigitPuzzle,
  type Request,
  type Response,
} from "../src/index.ts";
import { instantiateEngine, type WasmEngine } from "../src/wasm.ts";
import {
  answerOf,
  answerText,
  isCompletion,
  solveByCells,
} from "./enumerate-digits.ts";
import {
  checkPuzzle,
  checks,
  digitCase,
  digitChecks,
  digitGroupCases,
  digitMalformed,
  digits,
  expected,
  puzzleFiles,
  readFixture,
  repoRoot,
  sortSolutions,
} from "./fixtures.ts";

const wasmPath = join(repoRoot, "target", "wasm32-unknown-unknown", "release", "puzzle_wasm.wasm");

let engine: WasmEngine;

beforeAll(async () => {
  if (!existsSync(wasmPath)) {
    throw new Error(`${wasmPath} is missing. Build it with "npm run build:wasm".`);
  }
  engine = await instantiateEngine(readFileSync(wasmPath));
});

/** Sends a request and checks that the reply follows the response contract. */
const call = (request: Request | Record<string, unknown>): Response =>
  decodeResponse(JSON.parse(engine.call(JSON.stringify(request))));

const solutionsOf = (response: Response): Answer[] => {
  if (!("solutions" in response)) throw new Error(`Unexpected response ${JSON.stringify(response)}`);
  return response.solutions;
};

/** Every returned answer is a complete, distinct, independently valid completion the engine accepts. */
function expectGenuine(puzzle: DigitPuzzle, solutions: Answer[]): string[] {
  const texts = solutions.map((answer) => answerText(puzzle, answer));
  expect(new Set(texts).size).toBe(texts.length);
  for (const [index, text] of texts.entries()) {
    expect(isCompletion(puzzle, text), text).toBe(true);
    expect(solutions[index]).toEqual(answerOf(text));
    expect(call({ op: "check", puzzle, answer: solutions[index]! })).toEqual({ status: "valid" });
  }
  return texts;
}

const MORNING_ANSWER =
  "364791258782356149951482637519627483237814965648935712173248596496573821825169374";
const MORNING_SECOND =
  "368791254742356189951482637519627843237814965684935712173248596896573421425169378";

describe("WebAssembly engine against the digit fixtures", () => {
  it.each(digits.map((entry) => [entry.name, entry] as const))(
    "solves %s as expected",
    (_name, entry) => {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      const response = call({ op: "solve", puzzle });
      expect(response.status).toBe(entry.status);
      const texts = expectGenuine(puzzle, solutionsOf(response));
      // When there are few completions, the witnesses must be among them.
      const all = solveByCells(puzzle, 3);
      if (all.length <= 2) expect(new Set(texts)).toEqual(new Set(all));
    },
    30_000,
  );

  it("returns the issue's answers for Morning squares and Four corners", () => {
    const morning = decodeDigitPuzzle(digitCase("Morning squares").puzzle);
    expect(call({ op: "solve", puzzle: morning })).toEqual({
      status: "unique",
      solutions: [answerOf(MORNING_ANSWER)],
    });
    const withoutC1 = decodeDigitPuzzle(digitCase("Morning squares without C1").puzzle);
    const two = solutionsOf(call({ op: "solve", puzzle: withoutC1 }));
    expect(sortSolutions(two)).toEqual(sortSolutions([answerOf(MORNING_ANSWER), answerOf(MORNING_SECOND)]));
    const corners = decodeDigitPuzzle(digitCase("Four corners").puzzle);
    expect(call({ op: "solve", puzzle: corners })).toEqual({
      status: "unique",
      solutions: [answerOf("1234341241232341")],
    });
    const open = decodeDigitPuzzle(digitCase("Four corners without boxes").puzzle);
    expect(sortSolutions(solutionsOf(call({ op: "solve", puzzle: open })))).toEqual(
      sortSolutions([answerOf("1234341241232341"), answerOf("4231241331241342")]),
    );
  });

  it("reports a blank 9 by 9 with a tiny budget as inconclusive", () => {
    for (const name of ["Blank 9 by 9", "Blank 9 by 9 without boxes"]) {
      const puzzle = decodeDigitPuzzle(digitCase(name).puzzle);
      const response = call({ op: "solve", puzzle, limit: 1 });
      expect(response.status, name).toBe("inconclusive");
      expect(solutionsOf(response).length).toBeLessThanOrEqual(1);
      expectGenuine(puzzle, solutionsOf(response));
    }
  });

  it("never lets a budget change a conclusion, only stop the search early", () => {
    for (const entry of digits) {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      for (const limit of [1, 2, 10, 100, 1000]) {
        const response = call({ op: "solve", puzzle, limit });
        expect(["inconclusive", entry.status], `${entry.name} with ${limit}`).toContain(response.status);
        const solutions = solutionsOf(response);
        if (response.status === "inconclusive") expect(solutions.length).toBeLessThanOrEqual(1);
        expectGenuine(puzzle, solutions);
      }
    }
  });

  it.each(digitChecks.map((entry) => [entry.name, entry] as const))("checks %s", (_name, entry) => {
    const response = call({ op: "check", puzzle: entry.puzzle, answer: entry.answer });
    expect(response.status).toBe(entry.status);
    if (response.status !== "valid") {
      expect((response as { message: string }).message.length).toBeGreaterThan(0);
    }
  });

  it("explains invalid answers with coordinates", () => {
    for (const [name, pattern] of [
      ["Morning squares, second answer changes the given 4 at C1", /\bC1\b/],
      ["Morning squares answer with I9 as 3, repeating row 9 and column I", /\bI9\b|\brow 9\b|\bcolumn I\b/i],
      ["Morning squares answer with A1 and B1 swapped, changing the given 6 at B1", /\bB1\b/],
      ["Morning squares answer with H9 and I9 swapped, changing the given 7 at H9", /\bH9\b/],
      ["Four corners answer with D4 as 2", /\bD4\b|\brow 4\b|\bcolumn D\b/i],
    ] as const) {
      const entry = digitChecks.find((candidate) => candidate.name === name);
      if (!entry) throw new Error(`Missing digit check ${name}`);
      const response = call({ op: "check", puzzle: entry.puzzle, answer: entry.answer });
      expect(response.status, name).toBe("invalid");
      expect((response as { message: string }).message, name).toMatch(pattern);
    }
  });

  it.each(digitMalformed.map((entry) => [entry.name, entry.puzzle] as const))(
    "agrees that %s is malformed",
    (_name, input) => {
      const solve = call({ op: "solve", puzzle: input as Record<string, unknown> });
      expect(solve.status).toBe("error");
      expect((solve as { message: string }).message.length).toBeGreaterThan(0);
      const check = call({
        op: "check",
        puzzle: input as Record<string, unknown>,
        answer: answerOf("1234341241232341"),
      });
      expect(check.status).toBe("error");
    },
  );

  it("still solves and checks earlier puzzles with their usual answers", () => {
    for (const name of puzzleFiles) {
      const puzzle = decodePuzzle(readFixture(name));
      const response = call({ op: "solve", puzzle });
      expect(response.status).toBe(expected[name].status);
      for (const answer of solutionsOf(response)) {
        expect(answer.digits).toBeUndefined();
        expect(call({ op: "check", puzzle, answer })).toEqual({ status: "valid" });
      }
    }
    for (const entry of checks.slice(0, 10)) {
      expect(call({ op: "check", puzzle: checkPuzzle(entry) as Record<string, unknown>, answer: entry.answer }).status).toBe(
        entry.status,
      );
    }
  });

  it("refuses a digit puzzle in an unknown request shape", () => {
    const puzzle = digitCase("Four corners").puzzle;
    for (const request of [
      { op: "solve", puzzle, limit: 0 },
      { op: "solve", puzzle, seed: 1 },
      { op: "check", puzzle },
      { op: "explain", puzzle },
    ]) {
      expect(call(request).status, JSON.stringify(request)).toBe("error");
    }
  });
});

describe("WebAssembly engine against the custom group fixtures", () => {
  it.each(digitGroupCases.map((entry) => [entry.name, entry] as const))(
    "solves %s as expected",
    (_name, entry) => {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      const response = call({ op: "solve", puzzle });
      expect(response.status).toBe(entry.status);
      const texts = expectGenuine(puzzle, solutionsOf(response));
      const all = solveByCells(puzzle, 3);
      if (all.length <= 2) expect(new Set(texts)).toEqual(new Set(all));
    },
    30_000,
  );

  it("returns the issue's unique answers for the three acceptance examples", () => {
    for (const [name, text] of [
      ["Three and two", "1234431221433421"],
      ["Four hooks", "2431124331244312"],
      [
        "Crossing nine",
        "314785269785269431269134587697512843821346795453897612546923178978651324132478956",
      ],
    ] as const) {
      const puzzle = decodeDigitPuzzle(digitCase(name).puzzle);
      expect(call({ op: "solve", puzzle }), name).toEqual({ status: "unique", solutions: [answerOf(text)] });
    }
  });

  it("names the group and cells when the full answer breaks Group 2", () => {
    const puzzle = decodeDigitPuzzle(digitCase("Three and two").puzzle);
    const response = call({ op: "check", puzzle, answer: answerOf("1234341221434321") });
    expect(response.status).toBe("invalid");
    const message = (response as { message: string }).message;
    expect(message).toMatch(/\bgroup 2\b/i);
    expect(message).toMatch(/\bB2\b/);
    expect(message).toMatch(/\bC3\b/);
  });

  it("reports blank boards with diagonals and a tiny budget as inconclusive", () => {
    for (const name of ["Blank 9 by 9 with both diagonals", "Blank 9 by 9 without boxes, with both diagonals"]) {
      const puzzle = decodeDigitPuzzle(digitCase(name).puzzle);
      const response = call({ op: "solve", puzzle, limit: 1 });
      expect(response.status, name).toBe("inconclusive");
      expect(solutionsOf(response).length).toBeLessThanOrEqual(1);
      expectGenuine(puzzle, solutionsOf(response));
    }
  });

  it("never lets a budget change a conclusion with custom groups", () => {
    for (const entry of digitGroupCases) {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      for (const limit of [1, 10, 1000]) {
        const response = call({ op: "solve", puzzle, limit });
        expect(["inconclusive", entry.status], `${entry.name} with ${limit}`).toContain(response.status);
        const solutions = solutionsOf(response);
        if (response.status === "inconclusive") expect(solutions.length).toBeLessThanOrEqual(1);
        expectGenuine(puzzle, solutions);
      }
    }
  });
});
