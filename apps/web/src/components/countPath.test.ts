import { describe, expect, it } from "vitest";
import { cellsBetween, pathProblem, sharesSide, stepPath, tapPath, type PathBoard } from "./countPath";

// A 3 × 3 board without B2, as in the second acceptance example.
const board: PathBoard = { width: 3, height: 3, active: (cell) => cell >= 0 && cell < 9 && cell !== 4 };

function tapAll(cells: number[]): number[] {
  return cells.reduce<number[]>((path, cell) => tapPath(board, path, cell).cells, []);
}

describe("tapping a path", () => {
  it("starts, extends beside the end, and refuses other cells without losing the drawing", () => {
    expect(tapAll([0, 1, 2, 5])).toEqual([0, 1, 2, 5]);
    const far = tapPath(board, [0, 1], 6);
    expect(far.change).toBe("refused");
    expect(far.cells).toEqual([0, 1]);
    expect(far.message).toContain("not next to B1");
    expect(tapPath(board, [3], 4)).toMatchObject({ change: "refused", cells: [3] });
  });

  it("takes back the end and cuts the path short at an earlier cell", () => {
    expect(tapPath(board, [0, 1, 2], 2)).toMatchObject({ change: "shorten", cells: [0, 1] });
    expect(tapPath(board, [0], 0)).toMatchObject({ change: "clear", cells: [] });
    expect(tapPath(board, [0, 1, 2, 5], 1)).toMatchObject({ change: "cut", cells: [0, 1] });
  });

  it("knows which cells share a side", () => {
    expect(sharesSide(3, 2, 3)).toBe(false);
    expect(sharesSide(3, 2, 5)).toBe(true);
    expect(sharesSide(3, 0, 4)).toBe(false);
  });
});

describe("dragging a path", () => {
  it("extends through neighbors and retraces back over the previous cell", () => {
    let cells = [2];
    for (const cell of [5, 8, 7]) cells = stepPath(board, cells, cell).cells;
    expect(cells).toEqual([2, 5, 8, 7]);
    expect(stepPath(board, cells, 8)).toMatchObject({ change: "shorten", cells: [2, 5, 8] });
    expect(stepPath(board, cells, 4).change).toBe("refused");
    expect(stepPath(board, cells, 5).change).toBe("refused");
    expect(stepPath(board, cells, 7).change).toBe("refused");
  });

  it("follows a fast pointer through every cell it crosses, in order", () => {
    expect(cellsBetween(board, { x: 0.5, y: 0.5 }, { x: 2.5, y: 0.5 })).toEqual([1, 2]);
    expect(cellsBetween(board, { x: 2.5, y: 0.5 }, { x: 2.5, y: 2.5 })).toEqual([5, 8]);
    expect(cellsBetween(board, { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.4 })).toEqual([]);
    expect(cellsBetween(board, { x: 2.5, y: 2.5 }, { x: 4, y: 2.5 })).toEqual([]);
  });
});

describe("saving a path", () => {
  it("needs two to sixty-four distinct active cells in a chain", () => {
    expect(pathProblem(board, [])).toContain("at least 2 cells");
    expect(pathProblem(board, [0])).toContain("one more cell");
    expect(pathProblem(board, [0, 1])).toBeNull();
    expect(pathProblem(board, [0, 2])).toContain("share a side");
    expect(pathProblem(board, [1, 4])).toContain("cut out");
    expect(pathProblem(board, [0, 1, 0])).toContain("once");
    const wide: PathBoard = { width: 8, height: 8, active: () => true };
    const snake = Array.from({ length: 64 }, (_, step) => {
      const row = Math.floor(step / 8);
      return row * 8 + (row % 2 === 0 ? step % 8 : 7 - (step % 8));
    });
    expect(pathProblem(wide, snake)).toBeNull();
    expect(tapPath(wide, snake, 55).change).toBe("cut");
  });
});
