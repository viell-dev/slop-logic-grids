import { describe, expect, it } from "vitest";
import type { DigitPuzzle } from "../engine";
import {
  answerDifferences,
  answerFrom,
  blankDigitPuzzle,
  cellList,
  checkGroupDraft,
  clashesOf,
  cloneDigitPuzzle,
  conflictCells,
  customGroupsAt,
  customGroupsOf,
  describeClash,
  digitKey,
  emptyCellsOf,
  entriesOfAnswer,
  formatDigitGrid,
  gridDropsGroups,
  groupsOf,
  mainDiagonal,
  nextInspectedGroup,
  otherDiagonal,
  parseDigitGrid,
  rulesText,
  toggledGroupCell,
  valuesOf,
  withBoxes,
  withCustomGroup,
  withDigitTitle,
  withGiven,
  withGrid,
  withoutCustomGroup,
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

describe("custom groups", () => {
  const THREE_AND_TWO = "......12...3....";
  const FOUR_HOOKS = ".....24.3.2.....";
  const HOOKS = [[0, 1, 2, 4], [3, 5, 6, 7], [8, 9, 10, 12], [11, 13, 14, 15]];
  const CROSSING = `
...78..6.
78..6.43.
2..13..8.
.9......3
.2.....9.
4......1.
.4..23..8
.78.5..24
.3..78...
`;
  const CROSSING_ANSWER = "314785269785269431269134587697512843821346795453897612546923178978651324132478956";

  const grouped = (puzzle: DigitPuzzle, groups: readonly number[][]): DigitPuzzle =>
    groups.reduce((next, cells) => withCustomGroup(next, cells), puzzle);

  it("keeps a new board and an untouched design at version 11 until the first group", () => {
    const blank = blankDigitPuzzle(4);
    expect(blank.version).toBe(11);
    expect("groups" in blank.rules).toBe(false);
    expect(customGroupsOf(blank)).toEqual([]);
    const edited = withBoxes(withGiven(withDigitTitle(blank, "T"), 0, 1), false);
    expect(edited.version).toBe(11);
    expect(cloneDigitPuzzle(edited)).toEqual(edited);
    const one = withCustomGroup(blank, [5, 10]);
    expect(one).toMatchObject({ version: 12, rules: { boxes: { width: 2, height: 2 }, groups: [[5, 10]] } });
    expect(blank.version).toBe(11);
  });

  it("adds, changes and removes groups in file order and stays version 12 when empty", () => {
    let puzzle = grouped(blankDigitPuzzle(4), [[5, 9, 14], [5, 10]]);
    expect(customGroupsOf(puzzle)).toEqual([[5, 9, 14], [5, 10]]);
    puzzle = withCustomGroup(puzzle, [12, 5], 1);
    expect(customGroupsOf(puzzle)).toEqual([[5, 9, 14], [12, 5]]);
    expect(withCustomGroup(puzzle, [0, 1], 7)).toBe(puzzle);
    puzzle = withoutCustomGroup(puzzle, 0);
    expect(customGroupsOf(puzzle)).toEqual([[12, 5]]);
    puzzle = withoutCustomGroup(puzzle, 0);
    expect(puzzle).toMatchObject({ version: 12, rules: { groups: [] } });
    expect(withoutCustomGroup(blankDigitPuzzle(4), 0).version).toBe(11);
  });

  it("keeps groups through other edits, clones and same-size pastes, and drops them on another size", () => {
    const puzzle = grouped(blankDigitPuzzle(4), [[0, 5, 10, 15]]);
    const kept = (next: DigitPuzzle): void => {
      expect(next.version).toBe(12);
      expect(customGroupsOf(next)).toEqual([[0, 5, 10, 15]]);
    };
    kept(withBoxes(puzzle, false));
    kept(withBoxes(withBoxes(puzzle, false), true));
    kept(withGiven(puzzle, 3, 2));
    kept(withDigitTitle(puzzle, "Named"));
    kept(withGrid(puzzle, 4, [[0, 1]]));
    kept(cloneDigitPuzzle(puzzle));
    expect(gridDropsGroups(puzzle, 4)).toBe(false);
    expect(gridDropsGroups(puzzle, 9)).toBe(true);
    expect(gridDropsGroups(blankDigitPuzzle(4), 9)).toBe(false);
    expect(withGrid(puzzle, 9, [])).toMatchObject({ version: 12, width: 9, rules: { boxes: { width: 3, height: 3 }, groups: [] } });
    expect(withGrid(blankDigitPuzzle(4), 9, []).version).toBe(11);
    // The clone shares no arrays with the original.
    const copy = cloneDigitPuzzle(puzzle);
    expect(customGroupsOf(copy)[0]).not.toBe(customGroupsOf(puzzle)[0]);
  });

  it("changes the design key with groups, their order and the version", () => {
    const blank = blankDigitPuzzle(4);
    const one = grouped(blank, [[5, 10]]);
    expect(digitKey(one)).not.toBe(digitKey(blank));
    expect(digitKey(withoutCustomGroup(one, 0))).not.toBe(digitKey(blank));
    expect(digitKey(grouped(blank, [[5, 10], [0, 1]]))).not.toBe(digitKey(grouped(blank, [[0, 1], [5, 10]])));
    expect(digitKey(grouped(blank, [[10, 5]]))).not.toBe(digitKey(one));
  });

  it("names groups in clashes and lets short groups leave digits out", () => {
    const puzzle = grouped(blankDigitPuzzle(4), [[5, 9, 14], [5, 10]]);
    const values = gridValues("1234341221434321");
    const clashes = clashesOf(puzzle, values);
    expect(clashes.map((clash) => describeClash(puzzle, clash))).toEqual(["Group 2 has two 4s (B2, C3)."]);
    expect(groupsOf(puzzle).filter((group) => group.kind === "group").map((group) => group.index)).toEqual([0, 1]);
    // Group 1 holds 4, 1 and 2 with no 3, which is allowed.
    expect([5, 9, 14].map((cell) => values.get(cell))).toEqual([4, 1, 2]);
  });

  it("explains the rules with and without groups", () => {
    expect(rulesText(blankDigitPuzzle(9))).toBe("Fill every cell with a digit from 1 to 9. Each row, column and 3 × 3 box holds every digit once.");
    expect(rulesText(grouped(blankDigitPuzzle(4), [[0, 5]]))).toMatch(/Digits in the custom group must all differ; a group of 4 cells holds every digit once/);
    expect(rulesText(grouped(blankDigitPuzzle(4), [[0, 5], [1, 2]]))).toMatch(/each of the 2 custom groups/);
  });

  it("checks drawn groups and offers both diagonals", () => {
    const puzzle = grouped(blankDigitPuzzle(4), [[5, 10]]);
    expect(checkGroupDraft(puzzle, [3], null)).toEqual({ ok: false, problem: "few" });
    expect(checkGroupDraft(puzzle, [0, 1, 2, 3, 4], null)).toEqual({ ok: false, problem: "many" });
    expect(checkGroupDraft(puzzle, [10, 5], null)).toEqual({ ok: true, duplicate: 0 });
    expect(checkGroupDraft(puzzle, [10, 5], 0)).toEqual({ ok: true, duplicate: null });
    expect(checkGroupDraft(puzzle, [0, 1, 2, 3], null)).toEqual({ ok: true, duplicate: null });
    expect(mainDiagonal(9)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80]);
    expect(otherDiagonal(9)).toEqual([8, 16, 24, 32, 40, 48, 56, 64, 72]);
    expect(mainDiagonal(4)).toEqual([0, 5, 10, 15]);
    expect(otherDiagonal(4)).toEqual([3, 6, 9, 12]);
    expect(toggledGroupCell([3, 1], 2)).toEqual([3, 1, 2]);
    expect(toggledGroupCell([3, 1, 2], 1)).toEqual([3, 2]);
    expect(cellList(puzzle, [5, 10])).toBe("B2, C3");
  });

  it("steps the inspect key through the groups containing a cell", () => {
    const puzzle = grouped(blankDigitPuzzle(9), [mainDiagonal(9), [1, 2], otherDiagonal(9)]);
    expect(customGroupsAt(puzzle, 40)).toEqual([0, 2]);
    expect(nextInspectedGroup(puzzle, 40, null)).toBe(0);
    expect(nextInspectedGroup(puzzle, 40, 0)).toBe(2);
    expect(nextInspectedGroup(puzzle, 40, 2)).toBeNull();
    // A highlight of a group without the cell starts again at its first group.
    expect(nextInspectedGroup(puzzle, 40, 1)).toBe(0);
    expect(nextInspectedGroup(puzzle, 3, 1)).toBeNull();
  });

  it("counts Three and two independently", () => {
    const base = puzzleFrom(THREE_AND_TWO);
    expect(countBoards(base)).toBe(6);
    expect(countBoards(grouped(base, [[5, 9, 14]]))).toBe(2);
    expect(countBoards(grouped(base, [[5, 10]]))).toBe(4);
    const both = grouped(base, [[5, 9, 14], [5, 10]]);
    expect(countBoards(both)).toBe(1);
    expect(clashesOf(both, gridValues("1234431221433421"))).toEqual([]);
    expect(countBoards(withCustomGroup(both, [5, 12], 1))).toBe(0);
  });

  it("counts Four hooks independently", () => {
    const base = puzzleFrom(FOUR_HOOKS, false);
    expect(countBoards(base)).toBe(6);
    const hooks = grouped(base, HOOKS);
    expect(countBoards(hooks)).toBe(1);
    expect(clashesOf(hooks, gridValues("2431124331244312"))).toEqual([]);
    expect(countBoards(withBoxes(hooks, true))).toBe(0);
    expect(countBoards(withBoxes(base, true))).toBe(2);
    expect(countBoards(grouped(blankDigitPuzzle(4, false), HOOKS))).toBe(144);
  });

  it("counts Crossing nine independently", () => {
    const base = puzzleFrom(CROSSING);
    expect(countBoards(base)).toBe(217);
    expect(countBoards(grouped(base, [mainDiagonal(9)]))).toBe(2);
    expect(countBoards(grouped(base, [otherDiagonal(9)]))).toBe(14);
    const both = grouped(base, [mainDiagonal(9), otherDiagonal(9)]);
    expect(countBoards(both)).toBe(1);
    expect(clashesOf(both, gridValues(CROSSING_ANSWER))).toEqual([]);
  });
});
