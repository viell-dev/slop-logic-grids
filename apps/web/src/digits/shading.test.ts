import { describe, expect, it } from "vitest";
import { decodeDigitPuzzle, formatDigitPuzzle, type DigitPuzzle, type DigitShading } from "../engine";
import evenPicture from "../../../../examples/even-picture.logic-grid.json";
import { hintLimit } from "./hint";
import {
  EMPTY_MARKS,
  restoreMarks,
  sanitizeMarks,
  shadeState,
  storeMarks,
  withEntry,
  withShadeCycled,
} from "./marks";
import {
  answerDifferences,
  answerFrom,
  blankDigitPuzzle,
  cloneDigitPuzzle,
  digitKey,
  gridDropsGroups,
  rulesText,
  shadesOfAnswer,
  withBoxes,
  withCustomGroup,
  withGiven,
  withGrid,
  withoutCustomGroup,
  withShading,
} from "./model";
import {
  clueSummary,
  digitSetText,
  evenDigits,
  hasIndependentShading,
  overfullLines,
  parseRunInput,
  readShadedRuns,
  runInputText,
  shadeLineCells,
  shadingOf,
  shadingSentence,
  shadingTotalProblem,
} from "./shading";

const linked: DigitShading = { rows: [null, null, [1, 1], [2]], columns: [null, null, null, [2]], digits: [2, 4] };
const independentShading: DigitShading = { ...linked, digits: null };
const even = (): DigitPuzzle => decodeDigitPuzzle(evenPicture);
/** Row by row: the unique answer to Even picture. */
const EVEN_ANSWER = "1243431221343421";
const values = (text: string): Map<number, number> => new Map([...text].map((digit, cell) => [cell, Number(digit)]));

describe("run clue input", () => {
  it("only linked lines need exactly one shaded cell per selected digit", () => {
    const columns = [null, null, null, [3]];
    expect(shadingTotalProblem(linked)).toBeNull();
    expect(shadingTotalProblem({ ...independentShading, columns })).toBeNull();
    expect(shadingTotalProblem({ ...linked, columns })).toContain("Column D calls for 3 shaded cells");
    expect(shadingTotalProblem({ ...linked, rows: [[], null, null, null] })).toContain("Row 1 calls for 0");
  });

  it("reads blank as no clue and a lone 0 as an explicitly unshaded line", () => {
    expect(parseRunInput("", 4)).toEqual({ ok: true, clue: null });
    expect(parseRunInput("   ", 4)).toEqual({ ok: true, clue: null });
    expect(parseRunInput("0", 4)).toEqual({ ok: true, clue: [] });
    expect(parseRunInput("00", 4)).toEqual({ ok: true, clue: [] });
  });

  it("splits runs by spaces, commas or single digits", () => {
    expect(parseRunInput("1 1", 4)).toEqual({ ok: true, clue: [1, 1] });
    expect(parseRunInput("11", 4)).toEqual({ ok: true, clue: [1, 1] });
    expect(parseRunInput("2,1", 9)).toEqual({ ok: true, clue: [2, 1] });
    expect(parseRunInput("9", 9)).toEqual({ ok: true, clue: [9] });
  });

  it("rejects lengths past the board, zero runs among others, letters and too many runs", () => {
    expect(parseRunInput("5", 4).ok).toBe(false);
    expect(parseRunInput("1 0", 4).ok).toBe(false);
    expect(parseRunInput("a", 4).ok).toBe(false);
    expect(parseRunInput("-1", 4).ok).toBe(false);
    expect(parseRunInput("11111", 4).ok).toBe(false);
  });

  it("accepts clues that cannot fit and names them", () => {
    expect(parseRunInput("2 2", 4)).toEqual({ ok: true, clue: [2, 2] });
    expect(overfullLines({ ...linked, columns: [null, null, null, [2, 2]] }, 4)).toEqual(["Column D"]);
    expect(overfullLines(linked, 4)).toEqual([]);
  });

  it("writes clues back as they are typed", () => {
    expect(runInputText(null)).toBe("");
    expect(runInputText([])).toBe("0");
    expect(runInputText([1, 1])).toBe("1 1");
    for (const clue of [null, [], [2], [1, 2]]) {
      const parsed = parseRunInput(runInputText(clue), 4);
      expect(parsed).toEqual({ ok: true, clue });
    }
  });
});

describe("shading descriptions", () => {
  it("explains the digit link without formulas", () => {
    expect(shadingSentence({ kind: "digits", digits: [2, 4] }, 4)).toBe(
      "A cell is shaded exactly when its digit is one of 2 and 4 (the even digits). Every other cell stays clear.",
    );
    expect(shadingSentence({ kind: "digits", digits: [3] }, 4)).toContain("its digit is 3.");
    expect(shadingSentence({ kind: "digits", digits: [1, 3, 5] }, 9)).toContain("one of 1, 3 and 5.");
    expect(shadingSentence({ kind: "independent" }, 4)).toContain("separate answer");
    expect(digitSetText([8, 2, 6, 4], 9)).toBe("2, 4, 6 and 8 (the even digits)");
    expect(evenDigits(4)).toEqual([2, 4]);
  });

  it("summarizes the clued lines only", () => {
    expect(clueSummary(linked)).toEqual(["Row 3: 1 1", "Row 4: 2", "Column D: 2"]);
    expect(clueSummary({ ...linked, rows: [[], null, null, null], columns: [null, null, null, null] })).toEqual([
      "Row 1: no shaded cells",
    ]);
  });

  it("reads runs and line cells", () => {
    expect(readShadedRuns([true, false, true, true])).toEqual([1, 2]);
    expect(shadeLineCells(4, "row", 2)).toEqual([8, 9, 10, 11]);
    expect(shadeLineCells(4, "column", 3)).toEqual([3, 7, 11, 15]);
  });
});

describe("shading in the digit model", () => {
  it("reads the parent example and adds the rule to the play explanation", () => {
    const puzzle = even();
    expect(shadingOf(puzzle)).toEqual(linked);
    expect(hasIndependentShading(puzzle)).toBe(false);
    expect(rulesText(puzzle)).toContain("one of 2 and 4");
    expect(rulesText(puzzle)).toContain("shaded runs");
    expect(rulesText(blankDigitPuzzle(4))).not.toContain("shaded");
  });

  it("adds shading as version 13, keeping boxes, groups and their order", () => {
    const grouped = withCustomGroup(withGiven(blankDigitPuzzle(4), 0, 1), [0, 5]);
    const shaded = withShading(grouped, linked);
    expect(shaded.version).toBe(13);
    expect(Object.keys(shaded.rules)).toEqual(["boxes", "groups", "shading"]);
    expect(shaded.rules.boxes).toEqual({ width: 2, height: 2 });
    expect(shadingOf(shaded)).toEqual(linked);
    expect(shaded.givens).toEqual([[0, 1]]);
    // The file lists rule keys in the same order and reads back to the same design.
    const text = formatDigitPuzzle(cloneDigitPuzzle(shaded));
    expect(text.indexOf('"boxes"')).toBeLessThan(text.indexOf('"groups"'));
    expect(text.indexOf('"groups"')).toBeLessThan(text.indexOf('"shading"'));
    expect(digitKey(decodeDigitPuzzle(JSON.parse(text)))).toBe(digitKey(shaded));
  });

  it("leaves older documents alone until runs are added", () => {
    const plain = blankDigitPuzzle(4);
    expect(withShading(plain, null)).toBe(plain);
    expect(withBoxes(plain, false).version).toBe(11);
    expect(withCustomGroup(plain, [0, 5]).version).toBe(12);
  });

  it("keeps shading through boxes, groups, givens and same-size grids", () => {
    let puzzle = withShading(blankDigitPuzzle(4), linked);
    puzzle = withBoxes(puzzle, false);
    puzzle = withCustomGroup(puzzle, [0, 5]);
    puzzle = withGiven(puzzle, 3, 2);
    puzzle = withoutCustomGroup(puzzle, 0);
    puzzle = withGrid(puzzle, 4, [[1, 2]]);
    expect(puzzle.version).toBe(13);
    expect(shadingOf(puzzle)).toEqual(linked);
    expect(puzzle.rules.boxes).toBeNull();
    expect(gridDropsGroups(puzzle, 4)).toBe(false);
  });

  it("drops shading only when the board changes size, which asks first", () => {
    const puzzle = withShading(blankDigitPuzzle(4), linked);
    expect(gridDropsGroups(puzzle, 9)).toBe(true);
    const resized = withGrid(puzzle, 9, []);
    expect(resized.version).toBe(13);
    expect(shadingOf(resized)).toBeNull();
  });

  it("removing shading keeps version 13 without it, so the key differs from the older file", () => {
    const plain = blankDigitPuzzle(4);
    const removed = withShading(withShading(plain, linked), null);
    expect(removed.version).toBe(13);
    expect(shadingOf(removed)).toBeNull();
    expect(digitKey(removed)).not.toBe(digitKey(plain));
    expect(digitKey(withShading(plain, linked))).not.toBe(digitKey(withShading(plain, independentShading)));
  });

  it("clones without sharing arrays", () => {
    const puzzle = withShading(blankDigitPuzzle(4), linked);
    const copy = cloneDigitPuzzle(puzzle);
    expect(copy).toEqual(puzzle);
    expect(shadingOf(copy)!.rows[2]).not.toBe(shadingOf(puzzle)!.rows[2]);
  });
});

describe("answers with shading", () => {
  it("sends only digits when shading follows them", () => {
    const answer = answerFrom(even(), values(EVEN_ANSWER));
    expect(answer).not.toBeNull();
    expect(answer).not.toHaveProperty("shaded");
    expect(shadesOfAnswer(even(), answer!)).toBeNull();
  });

  it("needs every cell's shade, givens included, for independent shading", () => {
    const puzzle = withShading(even(), independentShading);
    const full = values(EVEN_ANSWER);
    const shades = new Map(Array.from({ length: 16 }, (_, cell) => [cell, cell === 2 || cell === 7] as [number, boolean]));
    expect(answerFrom(puzzle, full, shades)).toEqual({
      colors: [],
      edges: [],
      digits: [...full].map(([cell, digit]) => [cell, digit]),
      shaded: [2, 7],
    });
    const missing = new Map(shades);
    missing.delete(0);
    expect(answerFrom(puzzle, full, missing)).toBeNull();
    const clear = new Map(Array.from({ length: 16 }, (_, cell) => [cell, false] as [number, boolean]));
    expect(answerFrom(puzzle, full, clear)?.shaded).toEqual([]);
  });

  it("finds cells that differ only in shading", () => {
    const digits = [...values(EVEN_ANSWER)].map(([cell, digit]): [number, number] => [cell, digit]);
    const first = { colors: [], edges: [], digits, shaded: [1, 3] };
    const second = { colors: [], edges: [], digits, shaded: [3, 4] };
    expect(answerDifferences(first, second)).toEqual([1, 4]);
    const view = shadesOfAnswer(withShading(even(), independentShading), first)!;
    expect(view.size).toBe(16);
    expect(view.get(1)).toBe(true);
    expect(view.get(0)).toBe(false);
  });
});

describe("shade marks", () => {
  const puzzle = withShading(even(), independentShading);

  it("cycle undecided, shaded, clear and back on any cell, givens included", () => {
    let marks = withShadeCycled(puzzle, EMPTY_MARKS, 0);
    expect(shadeState(marks, 0)).toBe("shaded");
    marks = withShadeCycled(puzzle, marks, 0);
    expect(shadeState(marks, 0)).toBe("clear");
    marks = withShadeCycled(puzzle, marks, 0);
    expect(shadeState(marks, 0)).toBe("undecided");
    expect(marks.shades.size).toBe(0);
  });

  it("keep digits and notes, and do nothing without independent shading", () => {
    let marks = withEntry(puzzle, EMPTY_MARKS, 1, 2);
    marks = withShadeCycled(puzzle, marks, 1);
    expect(marks.entries.get(1)).toBe(2);
    expect(shadeState(marks, 1)).toBe("shaded");
    marks = withEntry(puzzle, marks, 1, 3);
    expect(shadeState(marks, 1)).toBe("shaded");
    expect(withShadeCycled(even(), EMPTY_MARKS, 1)).toBe(EMPTY_MARKS);
    expect(withShadeCycled(puzzle, EMPTY_MARKS, 16)).toBe(EMPTY_MARKS);
  });

  it("are stored and restored, and dropped when shading stops being an answer", () => {
    let marks = withShadeCycled(puzzle, EMPTY_MARKS, 0);
    marks = withShadeCycled(puzzle, withShadeCycled(puzzle, marks, 5), 5);
    const stored = storeMarks(marks);
    expect(stored.shades).toEqual([
      [0, true],
      [5, false],
    ]);
    const restored = restoreMarks(puzzle, JSON.parse(JSON.stringify(stored)));
    expect([...restored.shades]).toEqual([
      [0, true],
      [5, false],
    ]);
    expect(sanitizeMarks(puzzle, marks)).toBe(marks);
    expect(sanitizeMarks(even(), marks).shades.size).toBe(0);
    expect(storeMarks(EMPTY_MARKS)).not.toHaveProperty("shades");
  });
});

describe("hints", () => {
  it("are unavailable with shading and explained, but work for version 13 without it", () => {
    expect(hintLimit(even())).toMatch(/not available/u);
    expect(hintLimit(withShading(withShading(even(), null), null))).toBeNull();
    expect(hintLimit(blankDigitPuzzle(4))).toBeNull();
  });
});
