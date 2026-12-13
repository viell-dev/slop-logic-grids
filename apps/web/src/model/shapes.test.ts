import { describe, expect, it } from "vitest";
import type { Puzzle, RegionShape } from "../engine";
import { blankPuzzle, withAnswerMode, withHoleToggled, withRegionShape, withRules } from "./puzzle";
import {
  checkTemplate,
  describeShape,
  mirrorImage,
  normalizeCells,
  regionWarnings,
  shapeTurns,
  templateIndex,
  templateIndices,
  uncoveredCells,
  type TemplateCell,
} from "./shapes";

const shape = (...cells: [number, number][]): RegionShape => ({ cells, transformations: "rotations" });
const indices = (...cells: TemplateCell[]): number[] => cells.map(([x, y]) => templateIndex(x, y));

const L_TROMINO = shape([0, 0], [0, 1], [1, 1]);
const STRAIGHT_THREE = shape([0, 0], [1, 0], [2, 0]);
const SQUARE = shape([0, 0], [1, 0], [0, 1], [1, 1]);
const T_TETROMINO = shape([0, 0], [1, 0], [2, 0], [1, 1]);
const S_TETROMINO = shape([1, 0], [2, 0], [0, 1], [1, 1]);
const L_TETROMINO = shape([0, 0], [0, 1], [0, 2], [1, 2]);
const PLUS = shape([1, 0], [0, 1], [1, 1], [2, 1], [1, 2]);

const regionBoard = (width: number, height: number, holes: number[] = []): Puzzle => {
  let puzzle = withAnswerMode(blankPuzzle(width, height), "borders");
  for (const hole of holes) {
    const cut = withHoleToggled(puzzle, hole);
    if (cut.ok) puzzle = cut.puzzle;
  }
  return puzzle;
};

describe("drawing a template", () => {
  it("needs at least one cell", () => {
    expect(checkTemplate([])).toEqual({ valid: false, problem: "empty" });
  });

  it("refuses cells that only touch at corners, naming the separate pieces largest first", () => {
    const result = checkTemplate(indices([0, 0], [1, 1], [2, 1]));
    expect(result.valid).toBe(false);
    if (result.valid || result.problem !== "disconnected") throw new Error("Expected separate pieces");
    expect(result.groups.map((group) => group.length)).toEqual([2, 1]);
    expect(result.groups[1]).toEqual([[0, 0]]);
  });

  it("accepts a connected drawing anywhere on the grid, holes included, in row-major order", () => {
    const ring = indices([5, 5], [6, 5], [7, 5], [5, 6], [7, 6], [5, 7], [6, 7], [7, 7]);
    const result = checkTemplate([...ring].reverse());
    expect(result).toEqual({
      valid: true,
      shape: shape([5, 5], [6, 5], [7, 5], [5, 6], [7, 6], [5, 7], [6, 7], [7, 7]),
    });
  });

  it("accepts the whole grid and ignores repeated or impossible cells", () => {
    const all = Array.from({ length: 64 }, (_, index) => index);
    const result = checkTemplate([...all, 3, -1, 64, 2.5]);
    expect(result.valid && result.shape.cells.length).toBe(64);
  });

  it("puts a template back on the grid where it was drawn", () => {
    expect([...templateIndices(shape([6, 2], [6, 3], [7, 3]))].sort((a, b) => a - b)).toEqual(indices([6, 2], [6, 3], [7, 3]));
    expect(templateIndices(null).size).toBe(0);
  });
});

describe("turns and mirror images", () => {
  it("moves a shape to the top-left corner", () => {
    expect(normalizeCells([[7, 3], [6, 3], [6, 2]])).toEqual([
      [0, 0],
      [0, 1],
      [1, 1],
    ]);
  });

  it("lists each distinct quarter turn once", () => {
    expect(shapeTurns(L_TROMINO.cells)).toHaveLength(4);
    expect(shapeTurns(STRAIGHT_THREE.cells)).toEqual([
      [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
      [
        [0, 0],
        [0, 1],
        [0, 2],
      ],
    ]);
    expect(shapeTurns(SQUARE.cells)).toHaveLength(1);
    expect(shapeTurns(T_TETROMINO.cells)).toHaveLength(4);
    expect(shapeTurns(S_TETROMINO.cells)).toHaveLength(2);
    expect(shapeTurns(PLUS.cells)).toHaveLength(1);
  });

  it("starts with the template and turns it clockwise", () => {
    const [first, second] = shapeTurns(L_TROMINO.cells);
    expect(first).toEqual(L_TROMINO.cells);
    // X.      XX
    // XX  ->  X.
    expect(second).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
    ]);
  });

  it("shows the excluded mirror image only for shapes that no turn can match", () => {
    expect(mirrorImage(L_TROMINO.cells)).toBeNull();
    expect(mirrorImage(T_TETROMINO.cells)).toBeNull();
    expect(mirrorImage(STRAIGHT_THREE.cells)).toBeNull();
    expect(mirrorImage(S_TETROMINO.cells)).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ]);
    const flipped = mirrorImage(L_TETROMINO.cells);
    expect(flipped).not.toBeNull();
    for (const turn of shapeTurns(L_TETROMINO.cells)) expect(turn).not.toEqual(flipped);
  });

  it("describes a shape row by row", () => {
    expect(describeShape(L_TROMINO.cells)).toBe("3 cells, 2 columns by 2 rows; row 1: column 1; row 2: columns 1 and 2");
    expect(describeShape([[1, 1], [2, 1], [3, 1], [1, 2], [3, 2], [1, 3], [2, 3], [3, 3]])).toBe(
      "8 cells, 3 columns by 3 rows; row 1: columns 1–3; row 2: columns 1 and 3; row 3: columns 1–3",
    );
  });
});

describe("whether a shape can cover the board", () => {
  it("covers every cell of a three by two board with Ls", () => {
    expect(uncoveredCells(regionBoard(3, 2), L_TROMINO.cells)).toEqual([]);
  });

  it("covers nothing when no turn fits", () => {
    expect(uncoveredCells(regionBoard(3, 2), shape([0, 0], [1, 0], [2, 0], [3, 0]).cells)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("leaves out cells that only a placement over a hole would reach", () => {
    expect(uncoveredCells(regionBoard(3, 3), PLUS.cells)).toEqual([0, 2, 6, 8]);
    // Four by four without its top left quarter: an L still reaches every remaining cell.
    expect(uncoveredCells(regionBoard(4, 4, [0, 1, 4, 5]), L_TROMINO.cells)).toEqual([]);
  });
});

describe("region rule warnings", () => {
  it("keeps the size rule's own warnings when there is no shape", () => {
    expect(regionWarnings(withRules(regionBoard(4, 2), { regionSize: 3 })).map((warning) => warning.text)).toEqual([
      "8 cells cannot be split evenly into regions of 3.",
    ]);
    expect(regionWarnings(withRules(regionBoard(2, 1), { regionSize: 3 })).map((warning) => warning.text)).toEqual([
      "The board has only 2 cells, so regions of 3 cannot fit.",
    ]);
    expect(regionWarnings(regionBoard(3, 2))).toEqual([]);
  });

  it("offers to remove either rule when the size and shape disagree", () => {
    const conflict = withRules(withRegionShape(regionBoard(3, 2), L_TROMINO), { regionSize: 2 });
    expect(regionWarnings(conflict)).toEqual([
      {
        text: "The region size rule asks for 2 cells, but the region shape has 3, so the puzzle has no answer. Remove one of the rules or make them agree.",
        sizeConflict: true,
      },
    ]);
    expect(regionWarnings(withRules(conflict, { regionSize: 3 }))).toEqual([]);
  });

  it("explains a shape that is too large, uneven, or unable to reach some cells", () => {
    const seven = shape([0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0]);
    expect(regionWarnings(withRegionShape(regionBoard(3, 2), seven)).map((warning) => warning.text)).toEqual([
      "The region shape has 7 cells, but the board has only 6, so the shape cannot fit.",
    ]);
    const four = shape([0, 0], [1, 0], [2, 0], [3, 0]);
    expect(regionWarnings(withRegionShape(regionBoard(3, 2), four)).map((warning) => warning.text)).toEqual([
      "6 cells cannot be split evenly into shapes of 4 cells.",
      "The region shape does not fit on the board in any turn, so the puzzle has no answer.",
    ]);
    expect(regionWarnings(withRegionShape(regionBoard(3, 3), PLUS)).map((warning) => warning.text)).toEqual([
      "9 cells cannot be split evenly into shapes of 5 cells.",
      "No turn of the region shape fits over A1, C1, A3 and C3, so the puzzle has no answer.",
    ]);
  });

  it("does not repeat the size rule's count warnings for a shape of the same size", () => {
    const puzzle = withRules(withRegionShape(regionBoard(4, 2), L_TROMINO), { regionSize: 3 });
    expect(regionWarnings(puzzle).map((warning) => warning.text)).toEqual([
      "8 cells cannot be split evenly into regions of 3.",
    ]);
  });
});
