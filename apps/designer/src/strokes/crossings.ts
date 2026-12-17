/**
 * Where the path of the pointer goes, worked out from its ends and not by looking at points along the way. However
 * briefly the path crosses something, and however it was split into pointer events, the answer is the same.
 */
import type { Lattice } from "../geometry/lattice";
import type { Cell, Point } from "../geometry/names";
import { around, depths, distance, outlineOf, widthOf } from "../geometry/shape";

/** A stretch of the path that is shorter than this only touches. */
const TOUCH = 1e-9;

/** Every cell that the path from one point to another can come near. Some of the cells it gives are not crossed. */
export function cellsNear(lattice: Lattice, from: Point, to: Point, near?: Cell): Set<Cell> {
  const cells = new Set<Cell>();
  const seen = new Set<Cell>();
  let step = 0.25;
  for (let gone = 0, length = distance(from, to); ; gone += step) {
    const t = length > gone ? gone / length : 1;
    const cell = lattice.nearest([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], near);
    if (cell && !seen.has(cell)) {
      seen.add(cell);
      for (const other of around(lattice, cell)) cells.add(other);
      step = Math.min(step, widthOf(lattice, cell) / 4);
    }
    if (t === 1) return cells;
  }
}

/** The stretch of a straight path, as a part of its length, that lies at least so deep inside a convex outline. */
export function stretchInside(
  outline: readonly Point[],
  from: Point,
  to: Point,
  depth: number,
): [start: number, end: number] | null {
  let [start, end] = [0, 1];
  const [first, last] = [depths(outline, from), depths(outline, to)];
  for (let i = 0; i < outline.length; i++) {
    const [a, b] = [first[i]! - depth, last[i]! - depth];
    if (a < 0 && b < 0) return null;
    if (a < 0) start = Math.max(start, a / (a - b));
    else if (b < 0) end = Math.min(end, a / (a - b));
  }
  return end - start > TOUCH || (from[0] === to[0] && from[1] === to[1] && end >= start) ? [start, end] : null;
}

/**
 * The cells that a straight path gets into, in order. How far inside it has to get is a part of the cell's width, and
 * may differ for a cell.
 */
export function cellsCrossed(
  lattice: Lattice,
  from: Point,
  to: Point,
  depth: (cell: Cell) => number,
  near?: Cell,
): Cell[] {
  const crossed: { cell: Cell; start: number }[] = [];
  for (const cell of cellsNear(lattice, from, to, near)) {
    const outline = outlineOf(lattice, cell);
    const stretch = outline.length ? stretchInside(outline, from, to, depth(cell) * widthOf(lattice, cell)) : null;
    if (stretch) crossed.push({ cell, start: stretch[0] });
  }
  return crossed.sort((a, b) => a.start - b.start || (a.cell < b.cell ? -1 : 1)).map(({ cell }) => cell);
}
