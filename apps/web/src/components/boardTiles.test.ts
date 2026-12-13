import { describe, expect, it } from "vitest";
import type { Puzzle, TileRuns } from "../engine";
import {
  BACKGROUND,
  describeTile,
  effectiveTileStroke,
  luminance,
  markColor,
  tileClueEntries,
  tileShape,
  tileStrokeFrom,
  tileValueText,
} from "./boardTiles";

const RUNS: TileRuns = {
  background: "#161820",
  inks: [
    { id: 1, color: "#ffffff" },
    { id: 2, color: "#187ea8" },
    { id: 3, color: "#ffb54d" },
  ],
  tiles: [
    { id: "W", kind: "solid", ink: 1 },
    { id: "A", kind: "rising", top: 2, bottom: 3 },
    { id: "B", kind: "falling", top: 2, bottom: 3 },
  ],
  fixed: [[1, "W"]],
  rows: [[[1, "W"]], null],
  columns: [[], null, null],
};

/** A three by two board with the middle of the second row cut out. */
const PUZZLE = { width: 3, height: 2, holes: [4] } as unknown as Puzzle;

describe("tile shapes", () => {
  it("puts a rising tile's top ink at the upper left and a falling tile's at the upper right", () => {
    const rising = tileShape(RUNS, "A", 0, 0, 10);
    expect(rising.kind).toBe("rising");
    expect(rising.pieces).toEqual([
      { d: "M0 0h10L0 10Z", color: "#187ea8" },
      { d: "M10 0v10h-10Z", color: "#ffb54d" },
    ]);
    expect(rising.divider).toBe("M0 10L10 0");
    const falling = tileShape(RUNS, "B", 0, 0, 10);
    expect(falling.pieces).toEqual([
      { d: "M0 0h10v10Z", color: "#187ea8" },
      { d: "M0 0L10 10H0Z", color: "#ffb54d" },
    ]);
    expect(falling.divider).toBe("M0 0L10 10");
  });

  it("draws background in the puzzle's color with a cross, apart from a white tile", () => {
    const background = tileShape(RUNS, BACKGROUND, 0, 0, 40);
    expect(background.kind).toBe("background");
    expect(background.pieces[0]!.color).toBe("#161820");
    expect(background.cross).not.toBeNull();
    expect(background.mark).toBe("#ffffff");
    const white = tileShape(RUNS, "W", 0, 0, 40);
    expect(white.kind).toBe("solid");
    expect(white.cross).toBeNull();
    expect(white.mark).toBe("#000000");
  });

  it("keeps split tiles apart when their inks look identical", () => {
    const same: TileRuns = { ...RUNS, inks: RUNS.inks.map((ink) => ({ ...ink, color: "#187ea8" })) };
    const rising = tileShape(same, "A", 0, 0, 10);
    const falling = tileShape(same, "B", 0, 0, 10);
    expect(rising.pieces.map((piece) => piece.color)).toEqual(falling.pieces.map((piece) => piece.color));
    expect(rising.divider).not.toEqual(falling.divider);
    expect(tileShape(same, "W", 0, 0, 10).divider).toBeNull();
  });

  it("marks a missing reference instead of failing", () => {
    expect(tileShape(RUNS, "Z", 0, 0, 10).kind).toBe("missing");
  });

  it("picks the mark color with the better worst-case contrast", () => {
    expect(luminance("#ffffff")).toBeCloseTo(1);
    expect(luminance("#000000")).toBe(0);
    expect(markColor(["#ffffff", "#ffb54d"])).toBe("#000000");
    expect(markColor(["#000000", "#161820"])).toBe("#ffffff");
  });

  it("describes tiles and values in words", () => {
    expect(describeTile(RUNS, "A")).toBe("split rising (/), ink 2 #187EA8 upper left, ink 3 #FFB54D lower right");
    expect(describeTile(RUNS, "B")).toContain("upper right");
    expect(describeTile(RUNS, "W")).toBe("solid, ink 1 #FFFFFF");
    expect(tileValueText(null)).toBe("undecided");
    expect(tileValueText(".")).toBe("background");
    expect(tileValueText("A")).toBe("tile A");
  });
});

describe("tile clue entries", () => {
  it("reads no clue, an empty clue and runs", () => {
    expect(tileClueEntries(null)).toEqual([{ text: "–", tile: null }]);
    expect(tileClueEntries([])).toEqual([{ text: "0", tile: null }]);
    expect(tileClueEntries([[2, "A"], [1, "B"]])).toEqual([
      { text: "2", tile: "A" },
      { text: "1", tile: "B" },
    ]);
  });
});

describe("tile strokes", () => {
  it("erases a value that a tap or drag starts on, unless the cell is fixed", () => {
    expect(tileStrokeFrom("A", "A", false)).toEqual({ value: null, only: "A" });
    expect(tileStrokeFrom("A", "B", false)).toEqual({ value: "A", only: null });
    expect(tileStrokeFrom("A", "A", true)).toEqual({ value: "A", only: null });
    expect(tileStrokeFrom(".", ".", false)).toEqual({ value: null, only: "." });
    expect(tileStrokeFrom(null, "A", false)).toEqual({ value: null, only: null });
  });

  it("narrows a stroke to the cells it changes", () => {
    const marks = new Map([
      [0, "A"],
      [2, "."],
    ]);
    // Cell 1 is fixed, 4 is a hole and 9 is off the board.
    expect(effectiveTileStroke(PUZZLE, RUNS, marks, { cells: [0, 1, 2, 3, 4, 5, 9, 3], value: "A" })).toEqual({
      cells: [2, 3, 5],
      value: "A",
    });
    expect(effectiveTileStroke(PUZZLE, RUNS, marks, { cells: [0, 2, 3], value: null })).toEqual({ cells: [0, 2], value: null });
    expect(effectiveTileStroke(PUZZLE, RUNS, marks, { cells: [1, 4], value: "B" })).toBeNull();
    expect(effectiveTileStroke(PUZZLE, RUNS, marks, { cells: [3], value: "Q" })).toBeNull();
  });
});
