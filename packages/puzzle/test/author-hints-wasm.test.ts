import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  decodeResponse,
  DIGIT_PUZZLE_VERSIONS,
  DOCUMENT_VERSIONS,
  type Answer,
  type Response,
} from "../src/index.ts";
import { instantiateEngine, type WasmEngine } from "../src/wasm.ts";
import { authorHintCases, checkPuzzle, checks, digitChecks, digitHints, repoRoot, sortSolutions } from "./fixtures.ts";

const wasmPath = join(repoRoot, "target", "wasm32-unknown-unknown", "release", "puzzle_wasm.wasm");

let engine: WasmEngine;

beforeAll(async () => {
  if (!existsSync(wasmPath)) {
    throw new Error(`${wasmPath} is missing. Build it with "npm run build:wasm".`);
  }
  engine = await instantiateEngine(readFileSync(wasmPath));
});

/** Sends a request and checks that the reply follows the response contract. */
const call = (request: unknown): Response =>
  decodeResponse(JSON.parse(engine.call(JSON.stringify(request))));

/** A solve response with its solutions in a canonical order. */
const solved = (request: Record<string, unknown>): Response => {
  const response = call({ op: "solve", ...request });
  return "solutions" in response ? { ...response, solutions: sortSolutions(response.solutions) } : response;
};

type Puzzle = Record<string, unknown>;

const advice = ["Look at the two long diagonals.", "  Which cells can take a 3?\n", "Look at the two long diagonals."];

const withHints = (puzzle: Puzzle, hints: string[]): Puzzle => ({ ...puzzle, authorHints: hints });

const withoutHints = (puzzle: Puzzle): Puzzle => {
  const { authorHints: _, ...rest } = puzzle;
  return rest;
};

const validCases = authorHintCases.filter(({ valid }) => valid);
const isDigit = (puzzle: Puzzle): boolean => (DIGIT_PUZZLE_VERSIONS as readonly unknown[]).includes(puzzle.version);
const hasShading = (puzzle: Puzzle): boolean =>
  puzzle.version === 13 && (puzzle.rules as { shading: unknown }).shading !== null;

/** Missing cells make an answer malformed before the checker tests any rules. */
const incompleteAnswer = (puzzle: Puzzle): Answer =>
  isDigit(puzzle) ? { colors: [], edges: [], digits: [[0, 1]] } : { colors: [], edges: [] };

describe("WebAssembly engine with written hints", () => {
  it("reads puzzles with written hints (a module built before them refuses the field)", () => {
    const { puzzle } = validCases[0]!;
    const response = call({ op: "solve", puzzle });
    expect(
      response.status,
      `The engine module refused authorHints, so ${wasmPath} is stale: rebuild it with "npm run build:wasm". It replied ${JSON.stringify(response)}`,
    ).not.toBe("error");
  });

  it.each(validCases)("solves $name exactly as without the hints", ({ puzzle }) => {
    const plain = solved({ puzzle: withoutHints(puzzle) });
    expect(plain.status).not.toBe("error");
    expect(solved({ puzzle })).toEqual(plain);
    expect(solved({ puzzle: withHints(puzzle, advice) })).toEqual(plain);
    expect(solved({ puzzle, limit: 1 })).toEqual(solved({ puzzle: withoutHints(puzzle), limit: 1 }));
  });

  it.each(validCases)("checks answers to $name exactly as without the hints", ({ puzzle }) => {
    const plain = solved({ puzzle: withoutHints(puzzle) });
    for (const answer of "solutions" in plain ? plain.solutions : []) {
      const without = call({ op: "check", puzzle: withoutHints(puzzle), answer });
      expect(without.status).toBe("valid");
      expect(call({ op: "check", puzzle, answer })).toEqual(without);
    }
    const answer = incompleteAnswer(puzzle);
    const malformed = call({ op: "check", puzzle: withoutHints(puzzle), answer });
    expect(malformed.status).toBe("error");
    expect(call({ op: "check", puzzle, answer })).toEqual(malformed);
  });

  const invalid = [
    ...checks.map((entry) => ({ ...entry, puzzle: checkPuzzle(entry) })),
    ...digitChecks,
  ].filter(({ status }) => status === "invalid");

  it.each(invalid)("keeps the rule violation for $name", ({ puzzle, answer }) => {
    const verdict = call({ op: "check", puzzle, answer });
    expect(verdict.status).toBe("invalid");
    expect(call({ op: "check", puzzle: withHints(puzzle as Puzzle, advice), answer })).toEqual(verdict);
  });

  it.each(validCases.filter(({ puzzle }) => isDigit(puzzle)))(
    "gives the same mechanical hint for $name as without the hints",
    ({ puzzle }) => {
      const without = call({ op: "hint", puzzle: withoutHints(puzzle), entries: [] });
      expect(without.status === "error").toBe(hasShading(puzzle));
      expect(call({ op: "hint", puzzle, entries: [] })).toEqual(without);
    },
  );

  it.each(digitHints.map((entry) => [entry.name, entry] as const))(
    "answers the hint request %s the same with written hints",
    (_name, { request, expected }) => {
      const puzzle = request.puzzle as Puzzle;
      const without = call(request);
      const hinted = call({ ...request, puzzle: withHints(puzzle, advice) });
      if (expected.status === "error") {
        expect(hinted.status).toBe("error");
      } else {
        expect(hinted).toEqual(without);
      }
    },
  );

  it.each(authorHintCases.filter(({ valid }) => !valid))("refuses $name in every request", ({ puzzle }) => {
    const problem = call({ op: "solve", puzzle });
    expect(problem.status).toBe("error");
    expect(call({ op: "check", puzzle, answer: incompleteAnswer(puzzle) })).toEqual(problem);
    if (isDigit(puzzle)) expect(call({ op: "hint", puzzle, entries: [] })).toEqual(problem);
  });

  it.each([...DOCUMENT_VERSIONS])("refuses unpaired surrogates in version %i hints", (version) => {
    const { puzzle } = validCases.find(({ name }) => name === `version ${version} with two hints`)!;
    // JSON.stringify writes a lone surrogate as an escape such as \ud800, which the engine must refuse.
    for (const hint of [String.fromCharCode(0xd800), `Fine ${String.fromCharCode(0xdc00)}`]) {
      const bad = withHints(puzzle, ["Fine", hint]);
      expect(call({ op: "solve", puzzle: bad }).status).toBe("error");
      expect(call({ op: "check", puzzle: bad, answer: incompleteAnswer(puzzle) }).status).toBe("error");
    }
  });
});
