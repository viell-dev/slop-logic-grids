import { describe, expect, it } from "vitest";
import type { Puzzle } from "../engine";
import { emptyAttempt, type Attempt } from "../model/answers";
import { blankPuzzle, withEdgeClue, withHoleToggled } from "../model/puzzle";
import type { Paint } from "../model/regions";
import {
  CellTrace,
  SideTrace,
  borderIntent,
  effectiveStroke,
  strokeBoard,
  type GridPoint,
} from "./regionStrokes";

const REACH = 0.42;

function bordersPuzzle(width: number, height: number, holes: number[] = []): Puzzle {
  let puzzle = blankPuzzle(width, height, "borders");
  for (const hole of holes) {
    const result = withHoleToggled(puzzle, hole);
    if (!result.ok) throw new Error(result.message);
    puzzle = result.puzzle;
  }
  return puzzle;
}

function marks(borders: string[] = [], paint: [number, Paint][] = []): Attempt {
  return { ...emptyAttempt(), borders: new Set(borders), paint: new Map(paint) };
}

/** Traces a pointer path, starting on the side under the first point if there is one. */
function trace(puzzle: Puzzle, path: [number, number][]): string[] {
  const board = strokeBoard(puzzle);
  const [first, ...rest] = path.map(([x, y]): GridPoint => ({ x, y }));
  const sides = new SideTrace(board, first!, board.sideAt(first!, REACH));
  for (const point of rest) sides.moveTo(point);
  return sides.sides;
}

describe("board hit testing", () => {
  const puzzle = bordersPuzzle(3, 3, [4]);
  const board = strokeBoard(puzzle);

  it("finds active cells and nothing over holes or outside", () => {
    expect(board.cellAt({ x: 0.5, y: 0.5 })).toBe(0);
    expect(board.cellAt({ x: 2.9, y: 2.1 })).toBe(8);
    expect(board.cellAt({ x: 1.5, y: 1.5 })).toBeNull();
    expect(board.cellAt({ x: -0.1, y: 0.5 })).toBeNull();
    expect(board.cellAt({ x: 3.2, y: 0.5 })).toBeNull();
  });

  it("matches the diamond-shaped side targets and leaves corners to the cells", () => {
    expect(board.sideAt({ x: 1, y: 0.5 }, REACH)?.key).toBe("0-1");
    expect(board.sideAt({ x: 1.3, y: 0.5 }, REACH)?.key).toBe("0-1");
    expect(board.sideAt({ x: 0.5, y: 0.9 }, REACH)?.key).toBe("0-3");
    expect(board.sideAt({ x: 1.12, y: 0.12 }, REACH)).toBeNull();
    expect(board.sideAt({ x: 1.5, y: 0.5 }, REACH)).toBeNull();
    // The sides of a hole are not sides between two cells.
    expect(board.sideAt({ x: 1.5, y: 1 }, REACH)).toBeNull();
    expect(board.sideAt({ x: 0, y: 0.5 }, REACH)).toBeNull();
  });

  it("names the side between two neighboring corners", () => {
    expect(board.sideBetween({ column: 1, row: 0 }, { column: 1, row: 1 })).toBe("0-1");
    expect(board.sideBetween({ column: 1, row: 1 }, { column: 0, row: 1 })).toBe("0-3");
    expect(board.sideBetween({ column: 0, row: 0 }, { column: 1, row: 0 })).toBeNull();
    expect(board.sideBetween({ column: 1, row: 1 }, { column: 2, row: 1 })).toBeNull();
    expect(board.sideBetween({ column: 1, row: 1 }, { column: 2, row: 2 })).toBeNull();
  });
});

describe("tracing sides", () => {
  // The stepped divider from the issue: A A B / A B B on a 3 × 2 board.
  const puzzle = bordersPuzzle(3, 2);
  const stepped = ["1-2", "1-4", "3-4"];

  it("turns corners in one gesture", () => {
    expect(
      trace(puzzle, [
        [2, 0.5],
        [2, 0.8],
        [2, 1],
        [1.7, 1.05],
        [1.3, 1],
        [1, 1],
        [1, 1.4],
        [1, 1.9],
      ]),
    ).toEqual(stepped);
  });

  it("follows a fast movement that skips several corners", () => {
    expect(
      trace(puzzle, [
        [2, 0.5],
        [2, 1],
        [1, 1],
        [1, 2],
      ]),
    ).toEqual(stepped);
    expect(
      trace(puzzle, [
        [0.05, 1],
        [3, 1],
      ]),
    ).toEqual(["0-3", "1-4", "2-5"]);
  });

  it("ignores a small overshoot at a turn", () => {
    expect(
      trace(puzzle, [
        [2, 0.5],
        [2, 1.35],
        [1.4, 1.2],
        [1, 1.1],
        [1, 1.9],
      ]),
    ).toEqual(stepped);
  });

  it("collects each side once when the pointer goes back over it", () => {
    expect(
      trace(puzzle, [
        [0.05, 1],
        [3, 1],
        [0, 1],
        [2.5, 1],
      ]),
    ).toEqual(["0-3", "1-4", "2-5"]);
  });

  it("starts from a corner without taking a side until the pointer moves along one", () => {
    expect(trace(puzzle, [[1.1, 0.9]])).toEqual([]);
    expect(
      trace(puzzle, [
        [1.1, 0.9],
        [1.1, 1.2],
        [1, 1.7],
      ]),
    ).toEqual(["3-4"]);
  });

  it("takes nothing on a diagonal through a cell and picks up at the next corner", () => {
    const large = bordersPuzzle(3, 3);
    expect(
      trace(large, [
        [1, 1],
        [1.5, 1.5],
        [2, 2],
        [3, 2],
      ]),
    ).toEqual(["5-8"]);
  });

  it("never marks the rim or the sides of a hole", () => {
    const holed = bordersPuzzle(3, 3, [4]);
    expect(
      trace(holed, [
        [0.05, 1],
        [3, 1],
      ]),
    ).toEqual(["0-3", "2-5"]);
    expect(
      trace(holed, [
        [0, 0],
        [3, 0],
        [3, 3],
      ]),
    ).toEqual([]);
  });
});

describe("tracing cells", () => {
  it("fills every cell crossed by a fast movement and skips holes", () => {
    const holed = bordersPuzzle(3, 3, [4]);
    const board = strokeBoard(holed);
    const row = new CellTrace(board, { x: 0.5, y: 0.5 });
    row.moveTo({ x: 2.5, y: 0.5 });
    row.moveTo({ x: 0.5, y: 0.6 });
    expect(row.cells).toEqual([0, 1, 2]);
    const across = new CellTrace(board, { x: 0.5, y: 1.5 });
    across.moveTo({ x: 2.5, y: 1.5 });
    expect(across.cells).toEqual([3, 5]);
    const outside = new CellTrace(board, { x: -0.3, y: 0.5 });
    expect(outside.cells).toEqual([]);
  });
});

describe("stroke intent", () => {
  const puzzle = bordersPuzzle(3, 2);

  it("draws unless the gesture starts on a drawn border", () => {
    expect(borderIntent("border", ["1-2", "1-4"], puzzle, marks())).toBe(true);
    expect(borderIntent("border", ["1-2", "1-4"], puzzle, marks(["1-2"]))).toBe(false);
    expect(borderIntent("border", ["1-2", "1-4"], puzzle, marks(["1-4"]))).toBe(true);
    expect(borderIntent("border", [], puzzle, marks())).toBeNull();
    expect(borderIntent("erase-border", [], puzzle, marks())).toBe(false);
  });

  it("decides from the first side that is not fixed", () => {
    const fixed = withEdgeClue(puzzle, 1, 2, "border");
    expect(borderIntent("border", ["1-2", "1-4"], fixed, marks(["1-4"]))).toBe(false);
    expect(borderIntent("border", ["1-2"], fixed, marks())).toBeNull();
  });

  it("reports only the marks a stroke changes", () => {
    const fixed = withEdgeClue(puzzle, 1, 2, "open");
    const attempt = marks(["1-4"], [[0, "blue"]]);
    expect(effectiveStroke(fixed, attempt, { kind: "border", edges: ["1-2", "1-4", "3-4"], value: true })).toEqual({
      kind: "border",
      edges: ["3-4"],
      value: true,
    });
    expect(effectiveStroke(fixed, attempt, { kind: "border", edges: ["1-2", "3-4"], value: false })).toBeNull();
    expect(effectiveStroke(fixed, attempt, { kind: "paint", cells: [0, 1], value: "blue" })).toEqual({
      kind: "paint",
      cells: [1],
      value: "blue",
    });
    expect(effectiveStroke(fixed, attempt, { kind: "paint", cells: [1, 2], value: null })).toBeNull();
  });
});
