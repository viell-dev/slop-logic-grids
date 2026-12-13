import { describe, expect, it } from "vitest";
import type { Puzzle } from "../engine";
import { emptyAttempt, type Attempt } from "./answers";
import {
  blankPuzzle,
  blanksAreBackground,
  withAnswerMode,
  withColorClue,
  withHoleToggled,
  withRules,
  withRunInk,
  withRunLines,
  withRunsEnabled,
} from "./puzzle";
import {
  clueFits,
  COMPACT_RUN_LINE,
  isCompactLine,
  lineLength,
  lineSegments,
  parseRunText,
  runText,
  runWarnings,
  withBlanksAsBackground,
} from "./runClues";

const runPuzzle = (width: number, height: number, rows: (number[] | null)[], columns: (number[] | null)[]): Puzzle =>
  withRunLines(withRunsEnabled(withAnswerMode(blankPuzzle(width, height), "colors"), true), rows, columns);

const cut = (puzzle: Puzzle, id: number): Puzzle => {
  const result = withHoleToggled(puzzle, id);
  if (!result.ok) throw new Error(result.message);
  return result.puzzle;
};

describe("typed run clues", () => {
  it("reads an empty field as no clue and a lone 0 as no ink", () => {
    expect(parseRunText("")).toEqual({ ok: true, line: null });
    expect(parseRunText("   ")).toEqual({ ok: true, line: null });
    expect(parseRunText("0")).toEqual({ ok: true, line: [] });
    expect(parseRunText(" 00 ")).toEqual({ ok: true, line: [] });
  });

  it("reads runs separated by spaces or commas, or one digit per run", () => {
    for (const text of ["2 1", "2,1", " 2 , 1 ", "21"]) expect(parseRunText(text)).toEqual({ ok: true, line: [2, 1] });
    expect(parseRunText("1 13")).toEqual({ ok: true, line: [1, 1, 3] });
    expect(parseRunText("8")).toEqual({ ok: true, line: [8] });
  });

  it("explains what it cannot read", () => {
    expect(parseRunText("2 0")).toMatchObject({ ok: false, message: expect.stringMatching(/0 on its own/) });
    expect(parseRunText("10")).toMatchObject({ ok: false, message: expect.stringMatching(/0 on its own/) });
    expect(parseRunText("2-1")).toMatchObject({ ok: false, message: expect.stringMatching(/“2-1”/) });
    expect(parseRunText(", ;")).toMatchObject({ ok: false, message: expect.stringMatching(/leave the field empty/) });
    expect(parseRunText("1".repeat(26))).toMatchObject({ ok: false, message: expect.stringMatching(/at most 25 runs/) });
  });

  it("accepts up to 25 runs and runs longer than a short line, which only analysis rules out", () => {
    expect(parseRunText("9")).toEqual({ ok: true, line: [9] });
    expect(parseRunText("111111111")).toEqual({ ok: true, line: Array(9).fill(1) });
    expect(parseRunText("1".repeat(25))).toEqual({ ok: true, line: Array(25).fill(1) });
  });

  it("reads each number as one run on a line longer than nine cells", () => {
    expect(COMPACT_RUN_LINE).toBe(9);
    expect(parseRunText("21", 9)).toEqual({ ok: true, line: [2, 1] });
    expect(parseRunText("21", 10)).toEqual({ ok: true, line: [21] });
    for (const text of ["12 3", "12,3", "12.3", " 12 ; 3 ", "012 3"]) {
      expect(parseRunText(text, 25)).toEqual({ ok: true, line: [12, 3] });
    }
    expect(parseRunText("25", 25)).toEqual({ ok: true, line: [25] });
    expect(parseRunText("0", 25)).toEqual({ ok: true, line: [] });
    expect(parseRunText("26", 25)).toMatchObject({ ok: false, message: expect.stringMatching(/at most 25 .*separate runs/i) });
    expect(parseRunText("12 00", 25)).toMatchObject({ ok: false, message: expect.stringMatching(/0 on its own/) });
    expect(parseRunText("2a", 25)).toMatchObject({ ok: false, message: expect.stringMatching(/“2a”/) });
    expect(parseRunText(Array(25).fill("1").join(" "), 25)).toEqual({ ok: true, line: Array(25).fill(1) });
  });

  it("measures each line by the side it runs along", () => {
    const board = { width: 12, height: 5 };
    expect(lineLength(board, { axis: "row", index: 0 })).toBe(12);
    expect(lineLength(board, { axis: "column", index: 11 })).toBe(5);
    expect([9, 10].map(isCompactLine)).toEqual([true, false]);
  });

  it("writes each kind of clue so that reading it back gives the same clue", () => {
    for (const line of [null, [], [3], [1, 1, 2]]) {
      expect(parseRunText(runText(line))).toEqual({ ok: true, line });
    }
    for (const line of [null, [], [25], [12, 1, 10], Array(25).fill(1)]) {
      expect(parseRunText(runText(line), 25)).toEqual({ ok: true, line });
    }
    expect(runText(null)).toBe("");
    expect(runText([])).toBe("0");
  });
});

describe("clues against their lines", () => {
  it("fits runs in order between the ends and holes", () => {
    expect(clueFits([2, 1], [4])).toBe(true);
    expect(clueFits([2, 2], [4])).toBe(false);
    expect(clueFits([2, 2], [2, 2])).toBe(true);
    expect(clueFits([3], [2, 2])).toBe(false);
    // Order matters: a long run cannot go back to an earlier, larger stretch.
    expect(clueFits([1, 3], [3, 1])).toBe(false);
    expect(clueFits([3, 1], [3, 1])).toBe(true);
    expect(clueFits([], [])).toBe(true);
    expect(clueFits([1], [])).toBe(false);
  });

  it("reads the stretches of a line between holes", () => {
    const puzzle = cut(cut(runPuzzle(5, 2, [null, null], [null, null, null, null, null]), 2), 7);
    expect(lineSegments(puzzle, { axis: "row", index: 0 })).toEqual([2, 2]);
    expect(lineSegments(puzzle, { axis: "column", index: 2 })).toEqual([]);
    expect(lineSegments(puzzle, { axis: "column", index: 0 })).toEqual([2]);
  });

  it("warns about clues that cannot fit, alternation and fixed ink in empty lines", () => {
    const puzzle = runPuzzle(3, 2, [[4], [3]], [[], null, [1, 1]]);
    expect(runWarnings(puzzle)).toEqual([
      "Row 1 and column C ask for more ink than fits between the ends and holes, so the puzzle has no answer.",
    ]);
    expect(runWarnings(withRules(puzzle, { alternate: true }))).toContain(
      "Alternating colors allows no run longer than 1, but row 1 and row 2 ask for one, so the puzzle has no answer.",
    );
    expect(runWarnings(withColorClue(puzzle, 3, "blue"))).toContain(
      "Column A (A2) is marked 0 but holds a fixed ink cell, so the puzzle has no answer.",
    );
    // A fixed background cell is what an empty line asks for.
    expect(runWarnings(withColorClue(puzzle, 3, "yellow")).join(" ")).not.toMatch(/marked 0/);
    expect(runWarnings(runPuzzle(3, 2, [[3], [1, 1]], [null, null, null]))).toEqual([]);
  });
});

describe("blank cells as background", () => {
  it("applies only to a colors-only puzzle with a clue on every line", () => {
    const full = runPuzzle(2, 1, [[1]], [[1], []]);
    expect(blanksAreBackground(full)).toBe(true);
    expect(blanksAreBackground(withRunLines(full, [[1]], [[1], null]))).toBe(false);
    expect(blanksAreBackground(withAnswerMode(full, "both"))).toBe(false);
    expect(blanksAreBackground(withAnswerMode(blankPuzzle(2, 1), "colors"))).toBe(false);
  });

  it("marks every blank active cell without a fixed color as background, in the stored color", () => {
    const puzzle = cut(withColorClue(runPuzzle(3, 1, [[1]], [[1], [], []]), 1, "blue"), 2);
    const marks: Attempt = { ...emptyAttempt(), colors: new Map([[0, "blue"]]) };
    expect(withBlanksAsBackground(puzzle, marks)).toEqual({ attempt: marks, filled: 0 });
    const filled = withBlanksAsBackground(puzzle, emptyAttempt());
    expect(filled.filled).toBe(1);
    expect([...filled.attempt.colors]).toEqual([[0, "yellow"]]);
    const swapped = withRunInk(runPuzzle(2, 1, [[1]], [[1], []]), "yellow");
    expect([...withBlanksAsBackground(swapped, emptyAttempt()).attempt.colors]).toEqual([
      [0, "blue"],
      [1, "blue"],
    ]);
  });
});
