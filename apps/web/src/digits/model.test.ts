import { describe, expect, it } from "vitest";
import type { DigitPuzzle } from "../engine";
import {
  answerDifferences,
  answerFrom,
  blankDigitPuzzle,
  clashesOf,
  conflictCells,
  describeClash,
  digitKey,
  emptyCellsOf,
  entriesOfAnswer,
  formatDigitGrid,
  groupsOf,
  parseDigitGrid,
  valuesOf,
  withBoxes,
  withDigitTitle,
  withGiven,
  withGrid,
} from "./model";

const MORNING = `
.64..12..
...35....
95.482637
.1..2...3
237...965
6...3..1.
173248.96
....73...
..51..37.
`;
const MORNING_ANSWER = "364791258782356149951482637519627483237814965648935712173248596496573821825169374";
const MORNING_SECOND = "368791254742356189951482637519627843237814965684935712173248596896573421425169378";

function puzzleFrom(text: string, boxes = true): DigitPuzzle {
  const parsed = parseDigitGrid(text);
  if (!parsed.ok) throw new Error(parsed.message);
  return withGrid(blankDigitPuzzle(parsed.size, boxes, "Test"), parsed.size, parsed.givens);
}

function gridValues(text: string): Map<number, number> {
  return new Map(Array.from(text, (symbol, cell) => [cell, Number(symbol)]));
}

/** Counts complete boards by brute force over the groups, independently of the engine. */
function countBoards(puzzle: DigitPuzzle): number {
  const groups = groupsOf(puzzle);
  const size = puzzle.width;
  const values = valuesOf(puzzle, new Map());
  const peers = Array.from({ length: size * size }, (_, cell) => groups.filter((group) => group.cells.includes(cell)).flatMap((group) => group.cells));
  const search = (cell: number): number => {
    if (cell === size * size) return 1;
    if (values.has(cell) && puzzle.givens.some(([at]) => at === cell)) return search(cell + 1);
    let total = 0;
    for (let digit = 1; digit <= size; digit += 1) {
      if (peers[cell]!.some((peer) => peer !== cell && values.get(peer) === digit)) continue;
      values.set(cell, digit);
      total += search(cell + 1);
      values.delete(cell);
    }
    return total;
  };
  return search(0);
}

describe("digit grids as text", () => {
  it("reads Morning squares with whitespace ignored and writes it back", () => {
    const parsed = parseDigitGrid(MORNING);
    expect(parsed.ok && parsed.size).toBe(9);
    expect(parsed.ok && parsed.givens.length).toBe(40);
    const puzzle = puzzleFrom(MORNING);
    expect(formatDigitGrid(puzzle)).toBe(MORNING.trim());
    expect(puzzleFrom(formatDigitGrid(puzzle).replaceAll(".", "0"))).toEqual(puzzle);
  });

  it("reads a 4 × 4 grid with zeros for blanks", () => {
    const parsed = parseDigitGrid("0200 0410 0120 0040");
    expect(parsed).toEqual({ ok: true, size: 4, givens: [[1, 2], [5, 4], [6, 1], [9, 1], [10, 2], [14, 4]] });
  });

  it("explains input it cannot use", () => {
    expect(parseDigitGrid("   ")).toMatchObject({ ok: false, message: /Type or paste/ });
    expect(parseDigitGrid("12x4".padEnd(16, "."))).toMatchObject({ ok: false, message: /“x” is not a digit/ });
    expect(parseDigitGrid("123")).toMatchObject({ ok: false, message: /Found 3 cells/ });
    expect(parseDigitGrid("5".padEnd(16, "."))).toMatchObject({ ok: false, message: /A1 holds 5/ });
  });
});

describe("digit design edits", () => {
  it("sets, changes and removes givens in file order", () => {
    let puzzle = blankDigitPuzzle(9);
    puzzle = withGiven(puzzle, 80, 9);
    puzzle = withGiven(puzzle, 0, 1);
    puzzle = withGiven(puzzle, 80, 3);
    expect(puzzle.givens).toEqual([[80, 3], [0, 1]]);
    expect(withGiven(puzzle, 0, 1)).toBe(puzzle);
    expect(withGiven(puzzle, 80, null).givens).toEqual([[0, 1]]);
  });

  it("switches boxes on and off for both sizes", () => {
    expect(withBoxes(blankDigitPuzzle(4), false).rules.boxes).toBeNull();
    expect(withBoxes(blankDigitPuzzle(4, false), true).rules.boxes).toEqual({ width: 2, height: 2 });
    expect(withBoxes(blankDigitPuzzle(9, false), true).rules.boxes).toEqual({ width: 3, height: 3 });
    expect(groupsOf(blankDigitPuzzle(9)).length).toBe(27);
    expect(groupsOf(blankDigitPuzzle(9, false)).length).toBe(18);
    expect(groupsOf(blankDigitPuzzle(4)).find((group) => group.kind === "box" && group.index === 3)?.cells).toEqual([10, 11, 14, 15]);
  });

  it("keeps a design key independent of given order but sensitive to content", () => {
    const one = withGiven(withGiven(blankDigitPuzzle(4), 0, 1), 5, 2);
    const two = withGiven(withGiven(blankDigitPuzzle(4), 5, 2), 0, 1);
    expect(digitKey(one)).toBe(digitKey(two));
    expect(digitKey(withDigitTitle(one, "Other"))).not.toBe(digitKey(one));
    expect(digitKey(withBoxes(one, false))).not.toBe(digitKey(one));
  });

  it("clamps titles to the format limit", () => {
    expect(Array.from(withDigitTitle(blankDigitPuzzle(4), "x".repeat(150)).title).length).toBe(100);
  });
});

describe("conflicts", () => {
  it("reports an immediate duplicate when A1 becomes 6", () => {
    const puzzle = withGiven(puzzleFrom(MORNING), 0, 6);
    const clashes = clashesOf(puzzle, valuesOf(puzzle, new Map()));
    expect(clashes.map((clash) => describeClash(puzzle, clash))).toEqual([
      "Row 1 has two 6s (A1, B1).",
      "Column A has two 6s (A1, A6).",
      "Box 1 has two 6s (A1, B1).",
    ]);
    expect([...conflictCells(clashes)].sort((a, b) => a - b)).toEqual([0, 1, 45]);
  });

  it("finds no direct clash when F1 changes from 1 to 7", () => {
    const puzzle = withGiven(puzzleFrom(MORNING), 5, 7);
    expect(clashesOf(puzzle, valuesOf(puzzle, new Map()))).toEqual([]);
  });

  it("names columns and boxes", () => {
    const puzzle = blankDigitPuzzle(4);
    const clashes = clashesOf(puzzle, new Map([[0, 3], [4, 3]]));
    expect(clashes.map((clash) => describeClash(puzzle, clash))).toEqual(["Column A has two 3s (A1, A2).", "Box 1 has two 3s (A1, A2)."]);
  });
});

describe("answers", () => {
  it("confirms the published Morning squares answers independently", () => {
    const original = puzzleFrom(MORNING);
    const withoutC1 = withGiven(original, 2, null);
    for (const [puzzle, text] of [[original, MORNING_ANSWER], [withoutC1, MORNING_SECOND], [withoutC1, MORNING_ANSWER]] as const) {
      const values = gridValues(text);
      expect(clashesOf(puzzle, values)).toEqual([]);
      for (const [cell, digit] of puzzle.givens) expect(values.get(cell)).toBe(digit);
    }
    expect(clashesOf(original, gridValues(MORNING_SECOND))).toEqual([]);
    expect(gridValues(MORNING_SECOND).get(2)).not.toBe(4);
  });

  it("builds an answer only for a full board, ending at the last cell of row 9", () => {
    const puzzle = puzzleFrom(MORNING);
    const values = gridValues(MORNING_ANSWER);
    const answer = answerFrom(puzzle, values);
    expect(answer?.digits?.length).toBe(81);
    expect(answer?.digits?.at(-1)).toEqual([80, 4]);
    values.delete(80);
    expect(answerFrom(puzzle, values)).toBeNull();
    expect(emptyCellsOf(puzzle, values)).toEqual([80]);
  });

  it("shows witness entries and differences", () => {
    const puzzle = withGiven(puzzleFrom(MORNING), 2, null);
    const first = answerFrom(puzzle, gridValues(MORNING_ANSWER))!;
    const second = answerFrom(puzzle, gridValues(MORNING_SECOND))!;
    expect(entriesOfAnswer(puzzle, first).size).toBe(81 - 39);
    expect(answerDifferences(first, second)).toEqual([2, 8, 10, 16, 33, 34, 46, 47, 63, 69, 72, 80]);
  });

  it("counts blank 4 × 4 boards independently: 288 boxed and 576 unboxed", () => {
    expect(countBoards(blankDigitPuzzle(4))).toBe(288);
    expect(countBoards(blankDigitPuzzle(4, false))).toBe(576);
  });

  it("finds exactly the published Four corners answers", () => {
    const text = "0200 0410 0120 0040";
    const boxed = puzzleFrom(text);
    expect(countBoards(boxed)).toBe(1);
    expect(clashesOf(boxed, gridValues("1234341241232341"))).toEqual([]);
    const open = withBoxes(boxed, false);
    expect(countBoards(open)).toBe(2);
    expect(clashesOf(open, gridValues("4231241331241342"))).toEqual([]);
    expect(clashesOf(boxed, gridValues("4231241331241342")).length).toBeGreaterThan(0);
  });
});
