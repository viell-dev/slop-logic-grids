import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  decodeRequest,
  decodeResponse,
  hintIssue,
  type CellDigit,
  type DigitPuzzle,
  type HintRequest,
  type Response,
} from "../src/index.ts";
import { instantiateEngine, type WasmEngine } from "../src/wasm.ts";
import { digitGroups, solveByCells } from "./enumerate-digits.ts";
import { digitHint, digitHints, repoRoot, type DigitHintCase } from "./fixtures.ts";
import { Board, MAX_FORCED_STEPS, boardOf, candidatesOf, withEntries } from "./hint-reference.ts";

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

/** Boards small or constrained enough to enumerate every completion quickly. */
const enumerable = (puzzle: DigitPuzzle, entries: readonly CellDigit[]): boolean =>
  puzzle.width === 4 || puzzle.givens.length + entries.length >= 20;

/**
 * Checks a hint without trusting the engine's reasoning: the step fits the board, its technique's
 * premise holds on the placed digits, and every completion of the board agrees with it.
 */
function expectSound(request: HintRequest, response: Response): void {
  if (response.status !== "hint") throw new Error(`Expected a hint, got ${JSON.stringify(response)}`);
  const { puzzle, entries } = request;
  const { cell, digit, technique, message } = response;
  expect(hintIssue(request, response)).toBeUndefined();
  expect(message.trim()).not.toBe("");
  const options = candidatesOf(puzzle, entries, cell);
  expect(options).toContain(digit);
  if (technique === "naked-single") expect(options).toEqual([digit]);
  if (technique === "hidden-single") {
    const grid = boardOf(puzzle, entries);
    const n = puzzle.width;
    const only = digitGroups(puzzle).some(
      (group) =>
        group.length === n &&
        group.includes(cell) &&
        group.filter((at) => grid[at] === 0 && candidatesOf(puzzle, entries, at).includes(digit)).length === 1,
    );
    expect(only, "a full group with one place for the digit").toBe(true);
  }
  if (technique === "contradiction") {
    expect(options).toHaveLength(2);
    const other = options.find((option) => option !== digit)!;
    // The assumed digit has no completion, whatever chain the engine used to show it.
    expect(solveByCells(withEntries(puzzle, [...entries, [cell, other]]), 1)).toEqual([]);
    // Replay only the placements the player actually sees. A correct answer can have an
    // incomplete explanation if an earlier placement was dropped when shortening the proof.
    const board = new Board(puzzle);
    const trial = boardOf(puzzle, entries);
    const name = "ABCDEFGHI"[cell % puzzle.width]! + (1 + Math.floor(cell / puzzle.width));
    expect(message).toContain(`Suppose ${name} held ${other}.`);
    trial[cell] = other;
    const steps = [...message.matchAll(/Then ([A-I])([1-9]) must be ([1-9])/g)];
    expect(steps.length).toBeLessThanOrEqual(MAX_FORCED_STEPS);
    for (const [, column, row, value] of steps) {
      const at = (Number(row) - 1) * puzzle.width + "ABCDEFGHI".indexOf(column!);
      const forced = [...board.nakedSingles(trial), ...board.hiddenSingles(trial)];
      expect(forced, message).toContainEqual([at, Number(value)]);
      trial[at] = Number(value);
    }
    expect(board.dead(trial), message).toBe(true);
  }
  if (enumerable(puzzle, entries)) {
    for (const text of solveByCells(withEntries(puzzle, entries))) expect(Number(text[cell])).toBe(digit);
  }
}

describe("WebAssembly engine against the hint fixtures", () => {
  it("keeps earlier placements that occupy other cells of a full group", () => {
    // Assuming A1 = 4 eventually forces C2 = 2 in Group 1. That inference needs C4
    // to be occupied already, even though C4 doesn't block another cell with its digit.
    const puzzle: DigitPuzzle = {
      version: 12, title: "An occupied alternative", width: 4, height: 4,
      givens: [[1, 2], [4, 3], [5, 4]],
      rules: { boxes: null, groups: [[13, 6, 14, 3]] },
    };
    const request: HintRequest = { op: "hint", puzzle, entries: [] };
    const response = call(request);
    expect(response).toMatchObject({ status: "hint", technique: "contradiction" });
    expectSound(request, response);
  });

  it.each(digitHints.map((entry) => [entry.name, entry] as const))("answers %s", (_name, entry) => {
    const response = call(entry.request);
    const { expected } = entry;
    if (expected.status === "error") {
      expect(response.status).toBe("error");
      return;
    }
    if (expected.status === "no-hint") {
      expect(response).toMatchObject({ status: "no-hint", reason: expected.reason });
      expect((response as { message: string }).message.trim()).not.toBe("");
      return;
    }
    expect(response).toMatchObject(
      expected.cell === undefined
        ? { status: "hint", technique: expected.technique }
        : { status: "hint", technique: expected.technique, cell: expected.cell, digit: expected.digit },
    );
    expectSound(decodeRequest(entry.request) as HintRequest, response);
  });

  it("never lets a budget change a conclusion, only stop it early", () => {
    for (const entry of digitHints.filter(({ expected }) => expected.status !== "error")) {
      for (const limit of [1, 10, 1000]) {
        const response = call({ ...entry.request, limit });
        if (response.status === "no-hint" && response.reason === "limit") continue;
        const expected = entry.expected as DigitHintCase["expected"] & { reason?: string };
        if (expected.status === "no-hint" && expected.reason === "limit") {
          expect(response, `${entry.name} with ${limit}`).toMatchObject({ status: "no-hint", reason: "impossible" });
        } else if (expected.status === "no-hint") {
          expect(response, `${entry.name} with ${limit}`).toMatchObject({ status: "no-hint", reason: expected.reason });
        } else {
          expect(response.status, `${entry.name} with ${limit}`).toBe("hint");
          expectSound(decodeRequest({ ...entry.request, limit }) as HintRequest, response);
        }
      }
    }
  });

  it("fills Morning squares one hint at a time, then reports it complete", () => {
    const request = decodeRequest(digitHint("Morning squares").request) as HintRequest;
    const [answer] = solveByCells(request.puzzle);
    const entries: CellDigit[] = [];
    for (let step = 0; step < 41; step += 1) {
      const current: HintRequest = { ...request, entries: [...entries] };
      const response = call(current);
      expectSound(current, response);
      if (response.status !== "hint") return;
      expect(response.digit, `step ${step + 1}`).toBe(Number(answer![response.cell]));
      entries.push([response.cell, response.digit]);
    }
    expect(call({ ...request, entries })).toMatchObject({ status: "no-hint", reason: "complete" });
    // Undoing the last step offers a step again.
    const undone = entries.slice(0, -1);
    expectSound({ ...request, entries: undone }, call({ ...request, entries: undone }));
  });

  it("gives the same result whatever the order of the entries", () => {
    const forward = call(digitHint("Example 1 as entries on a blank board").request);
    expect(call(digitHint("Example 1 as entries in reverse order").request)).toEqual(forward);
  });
});
