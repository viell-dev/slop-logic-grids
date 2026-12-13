import type { CountTarget, Puzzle } from "./types.ts";

type Board = Pick<Puzzle, "width" | "height" | "holes">;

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
