import { describe, expect, it } from "vitest";
import type { Puzzle, RegionShape } from "../engine";
import {
  blankPuzzle,
  withAnswerMode,
  withAreaClue,
  withEdgeClue,
  withHoleToggled,
  withRegionShape,
  withRules,
  withShapeClue,
} from "./puzzle";
import {
  checkTemplate,
  describeShape,
  fitsAt,
  keyLetter,
  sameShape,
  shapeClueWarnings,
  shapeKey,
  shapeKeyMap,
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

describe("shape clues and their key", () => {
  /** The issue's asymmetric tetromino and its mirror image. */
  const S_SHAPE = shape([0, 0], [1, 0], [1, 1], [2, 1]);
  const Z_SHAPE = shape([1, 0], [2, 0], [0, 1], [1, 1]);

  it("treats turns of a shape as the same shape and its mirror image as another", () => {
    expect(sameShape(T_TETROMINO.cells, shape([1, 0], [0, 1], [1, 1], [1, 2]).cells)).toBe(true);
    expect(sameShape(S_SHAPE.cells, shape([1, 0], [0, 1], [1, 1], [0, 2]).cells)).toBe(true);
    expect(sameShape(S_SHAPE.cells, Z_SHAPE.cells)).toBe(false);
    expect(sameShape(L_TROMINO.cells, STRAIGHT_THREE.cells)).toBe(false);
  });

  it("letters shapes like spreadsheet columns", () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(keyLetter)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA"]);
  });

  it("gives clues of one shape one letter, in reading order, whatever turn they were drawn in", () => {
    let puzzle = regionBoard(4, 3);
    puzzle = withShapeClue(puzzle, 7, L_TROMINO);
    puzzle = withShapeClue(puzzle, 0, S_SHAPE);
    puzzle = withShapeClue(puzzle, 3, shape([1, 0], [0, 1], [1, 1])); // the L turned
    puzzle = withShapeClue(puzzle, 9, Z_SHAPE);
    const key = shapeKey(puzzle);
    expect(key.map(({ letter, cells }) => [letter, cells])).toEqual([
      ["A", [0]],
      ["B", [3, 7]],
      ["C", [9]],
    ]);
    expect(shapeKeyMap(key).get(7)?.letter).toBe("B");
    expect(shapeKeyMap(key).get(1)).toBeUndefined();
  });

  it("checks that some turn fits around the marked cell, holes included", () => {
    // Three by three without B2: an L of three fits at every cell; a straight four fits nowhere.
    const ring = regionBoard(3, 3, [4]);
    expect([0, 1, 2, 3, 5, 6, 7, 8].every((id) => fitsAt(ring, L_TROMINO.cells, id))).toBe(true);
    expect(fitsAt(ring, shape([0, 0], [1, 0], [2, 0], [3, 0]).cells, 0)).toBe(false);
    expect(fitsAt(ring, STRAIGHT_THREE.cells, 1)).toBe(true);
    expect(fitsAt(ring, SQUARE.cells, 0)).toBe(false);
    expect(fitsAt(ring, L_TROMINO.cells, 4)).toBe(false);
  });

  it("warns about clues no answer can satisfy and names each cell", () => {
    const board = regionBoard(3, 2);
    expect(shapeClueWarnings(withShapeClue(board, 0, T_TETROMINO))).toEqual([]);
    expect(shapeClueWarnings(withShapeClue(board, 0, PLUS))).toEqual([
      "No turn of shape A at A1 fits on the board around A1, so the puzzle has no answer.",
    ]);
    expect(shapeClueWarnings(withShapeClue(board, 0, shape([0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0])))).toEqual([
      "Shape A at A1 has 7 cells, but the board has only 6, so the puzzle has no answer.",
    ]);
    expect(shapeClueWarnings(withAreaClue(withShapeClue(board, 0, T_TETROMINO), 0, 3))).toEqual([
      "Shape A at A1 has 4 cells, but its area size is 3, so the puzzle has no answer.",
    ]);
    expect(shapeClueWarnings(withRules(withShapeClue(board, 0, T_TETROMINO), { regionSize: 2 }))).toEqual([
      "Shape A at A1 has 4 cells, but the region size rule asks for 2, so the puzzle has no answer.",
    ]);
    const global = withRegionShape(board, S_SHAPE);
    expect(shapeClueWarnings(withShapeClue(global, 0, shape([1, 0], [0, 1], [1, 1], [0, 2])))).toEqual([]);
    // The mirror image does not even reach A1 on two rows, as in the issue's second case.
    expect(shapeClueWarnings(withShapeClue(global, 0, Z_SHAPE))).toEqual([
      "No turn of shape A at A1 fits on the board around A1, so the puzzle has no answer.",
      "Shape A at A1 differs from the region shape every region must have, so the puzzle has no answer.",
    ]);
  });

  it("warns when fixed open sides join cells whose shapes differ, and not when they agree", () => {
    const joined = withEdgeClue(withEdgeClue(regionBoard(3, 2), 0, 1, "open"), 1, 2, "open");
    const two = withShapeClue(withShapeClue(joined, 0, T_TETROMINO), 2, shape([1, 0], [0, 1], [1, 1], [1, 2]));
    expect(shapeClueWarnings(two)).toEqual([]);
    expect(shapeClueWarnings(withShapeClue(two, 2, S_SHAPE))).toEqual([
      "No turn of shape B at C1 fits on the board around C1, so the puzzle has no answer.",
      "Fixed open sides join A1 and C1 into one region, but shape A at A1 and shape B at C1 differ, so the puzzle has no answer.",
    ]);
    // Without the open sides the same clues may lie in separate regions.
    expect(shapeClueWarnings(withShapeClue(withShapeClue(regionBoard(3, 2), 0, T_TETROMINO), 1, S_SHAPE))).toEqual([]);
  });

  it("lets a colors-only puzzle carry no shape clues", () => {
    const marked = withShapeClue(blankPuzzle(3, 2), 0, T_TETROMINO);
    expect(shapeKey(withAnswerMode(marked, "colors"))).toEqual([]);
  });
});
