import { describe, expect, expectTypeOf, it } from "vitest";
import {
  decodeRequest,
  decodeResponse,
  HINT_TECHNIQUES,
  hintIssue,
  NO_HINT_REASONS,
  type CellDigit,
  type DigitPuzzle,
  type ErrorResponse,
  type HintRequest,
  type HintResponse,
  type HintStepResponse,
  type HintTechnique,
  type NoHintReason,
  type NoHintResponse,
  type Request,
  type Response,
} from "../src/index.ts";
import { solveByCells, solveByExactCover, solveByRowPermutations } from "./enumerate-digits.ts";
import { digitHint, digitHints, type DigitHintCase } from "./fixtures.ts";
import {
  candidatesOf,
  digitsAcrossCompletions,
  refutedByChain,
  referenceHint,
  singlesReachDeadEnd,
  withEntries,
} from "./hint-reference.ts";

const puzzleOf = (entry: DigitHintCase): DigitPuzzle => entry.request.puzzle as DigitPuzzle;
const entriesOf = (entry: DigitHintCase): CellDigit[] => entry.request.entries as CellDigit[];
const wellFormed = digitHints.filter((entry) => entry.expected.status !== "error");
const malformed = digitHints.filter((entry) => entry.expected.status === "error");

/** Every completion of a hint case's board, counted two independent ways that must agree. */
function completions(entry: DigitHintCase): string[] {
  const board = withEntries(puzzleOf(entry), entriesOf(entry));
  const byCells = solveByCells(board).sort();
  expect(solveByExactCover(board).sort()).toEqual(byCells);
  if (board.width === 4) expect(solveByRowPermutations(board).sort()).toEqual(byCells);
  return byCells;
}

/** A9 style names for messages: columns A onwards, rows from 1. */
const cellName = (puzzle: DigitPuzzle, cell: number): string =>
  `${String.fromCharCode(65 + (cell % puzzle.width))}${Math.floor(cell / puzzle.width) + 1}`;

describe("hint protocol types", () => {
  it("widens requests and responses without changing solve or check", () => {
    expectTypeOf<HintRequest>().toEqualTypeOf<{
      op: "hint";
      puzzle: DigitPuzzle;
      entries: CellDigit[];
      limit?: number;
    }>();
    expectTypeOf<HintResponse>().toEqualTypeOf<HintStepResponse | NoHintResponse>();
    expectTypeOf<HintResponse>().not.toExtend<ErrorResponse>();
    expectTypeOf<HintTechnique>().toEqualTypeOf<"naked-single" | "hidden-single" | "contradiction">();
    expectTypeOf<NoHintReason>().toEqualTypeOf<"complete" | "conflict" | "impossible" | "stuck" | "limit">();
    expectTypeOf<Request["op"]>().toEqualTypeOf<"solve" | "check" | "hint">();
    expectTypeOf<Extract<Response, { status: "hint" | "no-hint" }>>().toEqualTypeOf<HintResponse>();
    expect([...HINT_TECHNIQUES]).toEqual(["naked-single", "hidden-single", "contradiction"]);
    expect([...NO_HINT_REASONS]).toEqual(["complete", "conflict", "impossible", "stuck", "limit"]);
  });
});

describe("the shared hint fixture", () => {
  it("names every case once and uses only the contract's results", () => {
    expect(new Set(digitHints.map(({ name }) => name)).size).toBe(digitHints.length);
    for (const { name, request, expected } of digitHints) {
      expect(request.op, name).toBe("hint");
      if (expected.status === "hint") {
        expect(HINT_TECHNIQUES, name).toContain(expected.technique);
        expect("cell" in expected, name).toBe("digit" in expected);
      } else if (expected.status === "no-hint") {
        expect(NO_HINT_REASONS, name).toContain(expected.reason);
      }
    }
    const results = new Set(
      digitHints.map(({ expected }) =>
        expected.status === "hint" ? expected.technique : expected.status === "no-hint" ? expected.reason : "error",
      ),
    );
    expect([...results].sort()).toEqual([...HINT_TECHNIQUES, ...NO_HINT_REASONS, "error"].sort());
  });

  it.each(wellFormed.map((entry) => [entry.name, entry] as const))(
    "decodes %s unchanged",
    (_name, entry) => {
      expect(decodeRequest(entry.request)).toEqual(entry.request);
    },
  );

  it.each(malformed.map((entry) => [entry.name, entry] as const))("refuses %s", (_name, entry) => {
    expect(() => decodeRequest(entry.request)).toThrow(/Invalid engine request/);
  });

  it("names the problem with each entry", () => {
    const message = (name: string): string => {
      try {
        decodeRequest(digitHint(name).request);
      } catch (error) {
        return (error as Error).message;
      }
      throw new Error(`${name} decoded`);
    };
    expect(message("An entry off the board")).toMatch(/entries\[0\]\[0\]: Cell 16 is outside the board \(0 to 15\)/);
    expect(message("An entry on a given with the same digit")).toMatch(/entries\[0\]\[0\]: Cell 0 has a given/);
    expect(message("Two entries on one cell")).toMatch(/entries\[1\]\[0\]: Cell 5 has more than one entry/);
    expect(message("Digit 5 on a 4 by 4 board")).toMatch(/entries\[0\]\[1\]: Digit 5 does not fit a 4 by 4 board/);
    expect(message("A budget of 0")).toMatch(/node budget/);
  });

  it("keeps the budget optional and copies the request", () => {
    const entry = digitHint("Example 1: D1 is the only digit left in row 1");
    const decoded = decodeRequest(entry.request);
    expect(decoded).not.toHaveProperty("limit");
    expect(decoded).not.toBe(entry.request);
    if (decoded.op !== "hint") throw new Error("Expected a hint request");
    expect(decoded.puzzle).not.toBe(entry.request.puzzle);
    expect(decodeRequest({ ...entry.request, limit: Number.MAX_SAFE_INTEGER })).toMatchObject({
      limit: Number.MAX_SAFE_INTEGER,
    });
  });

  it.each(wellFormed.map((entry) => [entry.name, entry] as const))(
    "derives the %s result independently",
    (_name, entry) => {
      const reference = referenceHint(puzzleOf(entry), entriesOf(entry));
      const { expected } = entry;
      if (expected.status === "no-hint" && expected.reason === "limit") {
        // Without the budget the board has no completion, and singles alone cannot show it.
        expect(reference).toEqual({ status: "no-hint", reason: "impossible" });
        expect(singlesReachDeadEnd(puzzleOf(entry), entriesOf(entry))).toBe(false);
        return;
      }
      if (expected.status === "no-hint") {
        expect(reference).toEqual(expected);
        return;
      }
      if (expected.status !== "hint" || reference.status !== "hint") throw new Error("Expected a hint");
      expect(reference.technique).toBe(expected.technique);
      if (expected.cell !== undefined) {
        expect(reference.steps).toEqual([[expected.cell, expected.digit]]);
      } else {
        // Unpinned cases really do allow more than one step.
        expect(reference.steps.length).toBeGreaterThan(1);
      }
    },
  );

  it.each(
    wellFormed
      .filter(
        (entry) =>
          entry.expected.status === "hint" &&
          // 9 by 9 cases here have one or two completions, so enumeration is quick.
          puzzleOf(entry).givens.length + entriesOf(entry).length >= (puzzleOf(entry).width === 9 ? 20 : 0),
      )
      .map((entry) => [entry.name, entry] as const),
  )("confirms every step for %s against all completions", (_name, entry) => {
    const reference = referenceHint(puzzleOf(entry), entriesOf(entry));
    if (reference.status !== "hint") throw new Error("Expected a hint");
    const across = digitsAcrossCompletions(puzzleOf(entry), entriesOf(entry));
    for (const [cell, digit] of reference.steps) {
      expect([...across.get(cell)!], cellName(puzzleOf(entry), cell)).toEqual([digit]);
    }
  });

  it("confirms each stuck board has a completion", () => {
    for (const entry of wellFormed.filter(({ expected }) => expected.status === "no-hint" && expected.reason === "stuck")) {
      expect(solveByCells(withEntries(puzzleOf(entry), entriesOf(entry)), 1), entry.name).toHaveLength(1);
    }
  });
});

describe("the examples in issue 41", () => {
  it("1: D1 must be 4 because row 1 holds the other three digits", () => {
    const entry = digitHint("Example 1: D1 is the only digit left in row 1");
    expect(completions(entry)).toHaveLength(12);
    expect(candidatesOf(puzzleOf(entry), [], 3)).toEqual([4]);
    expect([...digitsAcrossCompletions(puzzleOf(entry), []).get(3)!]).toEqual([4]);
  });

  it("2: the group A1, C2, B3 leaves six answers and forces 3 at B3", () => {
    const entry = digitHint("Example 2: B3 is 3 through the group, column B and row 3");
    expect(completions(digitHint("Example 2 without the group"))).toHaveLength(16);
    expect(completions(entry)).toHaveLength(6);
    const puzzle = puzzleOf(entry);
    expect(puzzle.rules.groups).toEqual([[0, 6, 9]]);
    expect([0, 6, 9].map((cell) => cellName(puzzle, cell))).toEqual(["A1", "C2", "B3"]);
    expect(cellName(puzzle, 9)).toBe("B3");
    // A1's 1 through the group, B1's 2 through column B and A3's 4 through row 3.
    expect(puzzle.givens).toEqual([[0, 1], [1, 2], [8, 4]]);
    expect(candidatesOf(puzzle, [], 9)).toEqual([3]);
    const ungrouped: DigitPuzzle = { ...puzzle, version: 12, rules: { boxes: null, groups: [] } };
    expect(candidatesOf(ungrouped, [], 9)).toEqual([1, 3]);
    expect([...digitsAcrossCompletions(puzzle, []).get(9)!]).toEqual([3]);
  });

  it("3: only D4 can hold 3 on the diagonal; the short diagonal forces nothing", () => {
    const entry = digitHint("Example 3: only D4 can hold 3 on the diagonal");
    expect(completions(entry)).toHaveLength(6);
    const puzzle = puzzleOf(entry);
    for (let cell = 0; cell < 16; cell += 1) {
      if (puzzle.givens.some(([given]) => given === cell)) continue;
      expect(candidatesOf(puzzle, [], cell).length, cellName(puzzle, cell)).toBeGreaterThan(1);
    }
    const diagonal = [0, 5, 10, 15].filter((cell) => candidatesOf(puzzle, [], cell).includes(3));
    expect(diagonal).toEqual([15]);
    expect([...digitsAcrossCompletions(puzzle, []).get(15)!]).toEqual([3]);

    const short = digitHint("Example 3 with the diagonal shortened to A1, B2 and D4");
    expect(completions(short)).toHaveLength(24);
    for (const [cell, digits] of digitsAcrossCompletions(puzzleOf(short), [])) {
      expect(digits.size, cellName(puzzleOf(short), cell)).toBeGreaterThan(1);
    }
  });

  it("4: assuming 4 at A1 runs into a contradiction, so A1 is 1", () => {
    const entry = digitHint("Example 4: assuming 4 at A1 leaves nowhere for 1 in row 3");
    expect(completions(entry)).toHaveLength(3);
    const puzzle = puzzleOf(entry);
    expect(referenceHint(puzzle, [])).toMatchObject({ technique: "contradiction" });
    expect(candidatesOf(puzzle, [], 0)).toEqual([1, 4]);
    expect(refutedByChain(puzzle, [], 0, 4)).toBe(true);
    // The issue's chain: D1 and B2 become 1, and row 3 has nowhere left for 1.
    const assumed: CellDigit[] = [[0, 4]];
    expect(candidatesOf(puzzle, assumed, 3)).toEqual([1]);
    expect(candidatesOf(puzzle, [...assumed, [3, 1]], 5)).toEqual([1]);
    const forced: CellDigit[] = [...assumed, [3, 1], [5, 1]];
    for (const cell of [9, 11]) expect(candidatesOf(puzzle, forced, cell)).not.toContain(1);
    expect([...digitsAcrossCompletions(puzzle, []).get(0)!]).toEqual([1]);
  });

  it("5: Morning squares has 41 open cells and a wrong entry without a clash has no completion", () => {
    const entry = digitHint("Morning squares");
    expect(81 - puzzleOf(entry).givens.length).toBe(41);
    expect(completions(entry)).toHaveLength(1);
    expect(completions(digitHint("Morning squares with F1 given as 7"))).toHaveLength(0);
    const wrong = digitHints.find(({ name }) => /^Morning squares with \d entered at A1 without a direct clash$/.test(name))!;
    const [[cell, digit]] = entriesOf(wrong) as [CellDigit];
    expect(candidatesOf(puzzleOf(wrong), [], cell)).toContain(digit);
    expect(completions(wrong)).toHaveLength(0);
  });
});

describe("hint responses", () => {
  const hint = { status: "hint", cell: 3, digit: 4, technique: "naked-single", message: "D1 is 4." };

  it("decodes hints and no-hint results and copies them", () => {
    expect(decodeResponse(hint)).toEqual(hint);
    for (const reason of NO_HINT_REASONS) {
      const response = { status: "no-hint", reason, message: "No step." };
      expect(decodeResponse(response)).toEqual(response);
    }
    expect(decodeResponse(hint)).not.toBe(hint);
  });

  it.each([
    ["an unknown technique", { ...hint, technique: "x-wing" }],
    ["an unknown reason", { status: "no-hint", reason: "unsure", message: "No step." }],
    ["a hint without a message", { status: "hint", cell: 3, digit: 4, technique: "naked-single" }],
    ["a blank hint explanation", { ...hint, message: " \n " }],
    ["an empty no-hint explanation", { status: "no-hint", reason: "stuck", message: "" }],
    ["a no-hint result without a reason", { status: "no-hint", message: "No step." }],
    ["digit 0", { ...hint, digit: 0 }],
    ["digit 10", { ...hint, digit: 10 }],
    ["a negative cell", { ...hint, cell: -1 }],
    ["a fractional cell", { ...hint, cell: 1.5 }],
    ["an extra field", { ...hint, steps: [] }],
    ["a no-hint result with a cell", { status: "no-hint", reason: "stuck", message: "No step.", cell: 3 }],
  ])("refuses %s", (_name, response) => {
    expect(() => decodeResponse(response)).toThrow(/Invalid engine response/);
  });

  it("accepts a hint on an empty cell whose digit no neighbor holds", () => {
    const request = decodeRequest(digitHint("Example 1 as entries on a blank board").request) as HintRequest;
    expect(hintIssue(request, { ...hint, status: "hint", technique: "naked-single" })).toBeUndefined();
  });

  it.each([
    ["a cell off the board", { cell: 16, digit: 4 }, /outside the board/],
    ["a digit too large for the board", { cell: 3, digit: 5 }, /does not fit a 4 by 4 board/],
    ["a cell with an entry", { cell: 2, digit: 4 }, /already holds a digit/],
    ["a digit repeated in its row", { cell: 3, digit: 1 }, /repeats the digit at cell 0/],
    ["a digit repeated in its column", { cell: 4, digit: 1 }, /repeats the digit at cell 0/],
    ["a digit repeated in its box", { cell: 4, digit: 2 }, /repeats the digit at cell 1/],
  ])("refuses a hint for %s", (_name, step, pattern) => {
    const request = decodeRequest(digitHint("Example 1 as entries on a blank board").request) as HintRequest;
    expect(hintIssue(request, { ...hint, status: "hint", technique: "naked-single", ...step })).toMatch(pattern);
  });

  it("refuses a hint on a given or repeating a digit in a custom group", () => {
    const request = decodeRequest(digitHint("Example 2: B3 is 3 through the group, column B and row 3").request) as HintRequest;
    const step = (cell: number, digit: number): HintStepResponse => ({ ...hint, status: "hint", technique: "naked-single", cell, digit });
    expect(hintIssue(request, step(8, 3))).toMatch(/already holds a digit/);
    expect(hintIssue(request, step(9, 1))).toMatch(/repeats the digit at cell 0/);
    expect(hintIssue(request, step(6, 1))).toMatch(/repeats the digit at cell 0/);
    expect(hintIssue(request, step(9, 3))).toBeUndefined();
  });
});
