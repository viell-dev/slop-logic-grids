import { digitGroupsOf } from "./modes.ts";
import type { CountTarget, DigitPuzzle, Puzzle } from "./types.ts";

/**
 * A board's geometry: its size and holes. These helpers depend only on the board, never on a file
 * version or its size limits, so rules of any version can share them.
 */
type Board = Pick<Puzzle, "width" | "height" | "holes">;

/**
 * Whether cells `a < b` share a side on a board `width` cells wide, numbering cells from 0 in
 * row-major order. A pair that wraps from the end of one row to the start of the next does not.
 */
export function areNeighbors(width: number, a: number, b: number): boolean {
  return (b === a + 1 && a % width !== width - 1) || b === a + width;
}

/** Active (non-hole) cell IDs in ascending order. */
export function activeCells(board: Board): number[] {
  const holes = new Set(board.holes);
  const cells: number[] = [];
  for (let cell = 0; cell < board.width * board.height; cell += 1) {
    if (!holes.has(cell)) cells.push(cell);
  }
  return cells;
}

/**
 * The cells a count clue's target looks at: a row's active cells left to right, a column's top to
 * bottom, or a path's cells in their stored order. Holes in a line are skipped, so a line of holes
 * has none. A line outside the board has none either.
 */
export function countCells(board: Board, target: CountTarget): number[] {
  if (target.kind === "path") return [...target.cells];
  const holes = new Set(board.holes);
  const { width, height } = board;
  const row = target.kind === "row";
  const length = row ? width : height;
  if (target.index < 0 || target.index >= (row ? height : width)) return [];
  const cells: number[] = [];
  for (let step = 0; step < length; step += 1) {
    const cell = row ? target.index * width + step : step * width + target.index;
    if (!holes.has(cell)) cells.push(cell);
  }
  return cells;
}

/**
 * Every pair of active cells that share a side, as `[a, b]` with `a < b`, sorted ascending. These
 * are the edges an answer assigns, in answer order.
 */
export function internalEdges(board: Board): Array<[a: number, b: number]> {
  const holes = new Set(board.holes);
  const { width, height } = board;
  const edges: Array<[number, number]> = [];
  for (let a = 0; a < width * height; a += 1) {
    if (holes.has(a)) continue;
    const right = a + 1;
    if (a % width !== width - 1 && !holes.has(right)) edges.push([a, right]);
    const below = a + width;
    if (below < width * height && !holes.has(below)) edges.push([a, below]);
  }
  return edges;
}

export interface DigitGroup {
  readonly kind: "row" | "column" | "box" | "group";
  /**
   * Zero-based within its kind: row 0 is the top row, box 0 the top-left box, and group 0 the first
   * custom group in the file, called Group 1.
   */
  readonly index: number;
  readonly cells: readonly number[];
}

/**
 * Built-in and custom groups in check order. Only groups as long as a row need every digit.
 */
export function allDigitGroups(puzzle: DigitPuzzle): DigitGroup[] {
  const size = puzzle.width;
  const groups: DigitGroup[] = [];
  for (let row = 0; row < size; row += 1) {
    groups.push({ kind: "row", index: row, cells: Array.from({ length: size }, (_, column) => row * size + column) });
  }
  for (let column = 0; column < size; column += 1) {
    groups.push({ kind: "column", index: column, cells: Array.from({ length: size }, (_, row) => row * size + column) });
  }
  const boxes = puzzle.rules.boxes;
  if (boxes !== null) {
    const across = size / boxes.width;
    for (let box = 0; box < size; box += 1) {
      const top = Math.floor(box / across) * boxes.height;
      const left = (box % across) * boxes.width;
      const cells: number[] = [];
      for (let y = 0; y < boxes.height; y += 1) {
        for (let x = 0; x < boxes.width; x += 1) cells.push((top + y) * size + left + x);
      }
      groups.push({ kind: "box", index: box, cells });
    }
  }
  digitGroupsOf(puzzle).forEach((cells, index) => groups.push({ kind: "group", index, cells }));
  return groups;
}
