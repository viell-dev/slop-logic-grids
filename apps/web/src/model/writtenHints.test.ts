import { describe, expect, it } from "vitest";
import { blankDigitPuzzle, cloneDigitPuzzle, digitKey, withCustomGroup, withGrid } from "../digits/model";
import { parsePuzzleText, puzzleFileText } from "./files";
import { blankPuzzle, clonePuzzle, puzzleKey, withRunsEnabled, withTitle } from "./puzzle";
import { addDigits } from "./starters";
import { withAuthorHints } from "./writtenHints";

const pages = ["Look at the upper left.", "Keep both possibilities.\nWhich fits?"];

describe("author hints follow the design", () => {
  it("copies the pages through ordinary edits and a change of puzzle family", () => {
    const blank = blankPuzzle(4, 4, "colors");
    const grid = withAuthorHints(blank, pages);
    expect(grid.authorHints).not.toBe(pages);
    expect(clonePuzzle(grid).authorHints).not.toBe(grid.authorHints);
    expect(puzzleKey(grid)).not.toBe(puzzleKey(blank));
    const titled = withTitle(grid, "A new picture");
    const copy = addDigits(withRunsEnabled(titled, true)).puzzle!;
    expect(copy.authorHints).toEqual(pages);
    expect(copy.authorHints).not.toBe(titled.authorHints);
    expect(parsePuzzleText(puzzleFileText(copy))).toEqual(copy);
    expect(withAuthorHints(grid, [])).toEqual(blank);
    expect(blank).not.toHaveProperty("authorHints");
  });

  it("treats ordering as a design edit and keeps the text through digit rule changes", () => {
    const blank = blankDigitPuzzle(4);
    const grid = withAuthorHints(blank, pages);
    expect(grid.version).toBe(blank.version);
    expect(digitKey(grid)).not.toBe(digitKey(withAuthorHints(grid, [...pages].reverse())));
    expect(digitKey(withAuthorHints(grid, []))).toBe(digitKey(blank));
    const clone = cloneDigitPuzzle(grid);
    expect(clone.authorHints).not.toBe(grid.authorHints);
    const grouped = withCustomGroup(clone, [0, 5]);
    expect(withGrid(grouped, 4, [[0, 1]]).authorHints).toEqual(pages);
    expect(parsePuzzleText(puzzleFileText(grouped))).toEqual(grouped);
  });
});
