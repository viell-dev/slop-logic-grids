import type { Lattice } from "./lattice";
import type { Cell, Corner, Point } from "./names";
import { across, outlineOf, sidesOf } from "./shape";

/** One corner of an outline, as this cell of the group shows it. */
export interface Turn { corner: Corner; cell: Cell; point: Point }

/**
 * The closed outlines of a group of cells, outer rims clockwise and the rims of holes the other way round. Where the
 * group meets itself only at a corner, the outlines stay apart. Across a gap inside the group an outline runs straight
 * from the one edge to the other. Where the cells at the `edge` of the group are known, only they are looked at.
 */
export function outlinesOf(lattice: Lattice, cells: Iterable<Cell>, edge: Iterable<Cell> = cells): Turn[][] {
  const group = new Set(cells);
  const edges = new Map<string, { cell: Cell; index: number }>();
  for (const cell of edge) {
    sidesOf(lattice, cell).forEach((side, index) => {
      const other = across(lattice, cell, side);
      if (!other || !group.has(other)) edges.set(`${cell} ${index}`, { cell, index });
    });
  }
  const outlines: Turn[][] = [];
  for (const [first, edge] of edges) {
    const turns: Turn[] = [];
    let { cell, index } = edge;
    let at = first;
    while (edges.delete(at)) {
      const turn = (): Turn => {
        const corner = lattice.corners(cell)[index]!;
        return { corner, cell, point: lattice.point(corner, cell) };
      };
      turns.push(turn());
      index = (index + 1) % lattice.corners(cell).length;
      turns.push(turn());
      // Go round the corner through the cells of the group until a side has none behind it.
      const { corner } = turn();
      for (;;) {
        const other = across(lattice, cell, sidesOf(lattice, cell)[index]!);
        if (!other || !group.has(other)) break;
        cell = other;
        index = lattice.corners(cell).indexOf(corner);
      }
      at = `${cell} ${index}`;
    }
    outlines.push(tidy(turns));
  }
  return outlines;
}

/** Drops points that repeat the one before, and the last when it is the first again. Corners on a straight stretch stay. */
function tidy(turns: Turn[]): Turn[] {
  const repeats = (a: Turn, b: Turn) => Math.hypot(a.point[0] - b.point[0], a.point[1] - b.point[1]) < 1e-9;
  const kept = turns.filter((turn, i) => i === 0 || !repeats(turn, turns[i - 1]!));
  if (kept.length > 1 && repeats(kept[0]!, kept.at(-1)!)) kept.pop();
  return kept;
}

/** The lowest and highest coordinates of some points, or null when there are none. */
export function boundsOf(points: Iterable<Point>): Bounds | null {
  let bounds: Bounds | null = null;
  for (const [x, y] of points) {
    bounds = bounds
      ? { left: Math.min(bounds.left, x), top: Math.min(bounds.top, y), right: Math.max(bounds.right, x), bottom: Math.max(bounds.bottom, y) }
      : { left: x, top: y, right: x, bottom: y };
  }
  return bounds;
}
export interface Bounds { left: number; top: number; right: number; bottom: number }

export const boundsOfCells = (lattice: Lattice, cells: Iterable<Cell>): Bounds | null => {
  const points = function* () {
    for (const cell of cells) yield* outlineOf(lattice, cell);
  };
  return boundsOf(points());
};
