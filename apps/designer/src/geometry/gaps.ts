import type { Lattice } from "./lattice";
import type { Cell, Point } from "./names";
import { add, around, centreOf, closest, depths, distance, dot, outlineOf, scale, subtract } from "./shape";

/** Extra space before a line of cells, counted along its axis. */
export interface Gap { axis: string; before: number; size: number }

/** The lowest and highest line of an axis that cells lie on. */
export function spanOf(lattice: Lattice, cells: Iterable<Cell>, axis: string): [low: number, high: number] {
  let [low, high] = [Infinity, -Infinity];
  for (const cell of cells) {
    const lane = lattice.lane(cell, axis);
    if (lane < low) low = lane;
    if (lane > high) high = lane;
  }
  return [low, high];
}

/** Whether a gap lies between two lines that a grid prints, given the lowest and highest of them. Only there does it open. */
export const opens = (gap: Gap, [low, high]: readonly [number, number]): boolean => low < gap.before && gap.before <= high;

/**
 * The gaps of a grid as they space its lattice. A gap belongs to its lines, and while one of them is taken away it waits.
 * It spaces nothing then, and the grid stays where it stood: one past the highest line is left out, and one at or below
 * the lowest moves every line alike.
 */
export function spacingOf(base: Lattice, cells: ReadonlySet<Cell>, gaps: readonly Gap[]): Gap[] {
  const spans = new Map<string, [number, number]>();
  return gaps.flatMap((gap) => {
    let span = spans.get(gap.axis);
    if (!span) spans.set(gap.axis, (span = spanOf(base, cells, gap.axis)));
    if (opens(gap, span)) return [gap];
    return gap.before <= span[0] ? [{ ...gap, before: -Infinity }] : [];
  });
}

/** A lattice whose cells are pushed apart, each by the gaps its lines have passed and square to those lines. */
export function withGaps(base: Lattice, gaps: readonly Gap[]): Lattice {
  if (!gaps.length) return base;
  const axes = base.axes
    .map((axis) => ({ axis, normal: across(base, axis), gaps: gaps.filter((gap) => gap.axis === axis) }))
    .filter((entry) => entry.gaps.length);

  const push = (cell: Cell): Point => {
    let moved: Point = [0, 0];
    for (const { axis, normal, gaps: own } of axes) {
      const lane = base.lane(cell, axis);
      for (const gap of own) if (gap.before <= lane) moved = add(moved, scale(normal, gap.size));
    }
    return moved;
  };
  const point: Lattice["point"] = (corner, from) => add(base.point(corner, from), push(from));
  // The pointer asks for the same few cells all the time.
  const known = new Map<Cell, { outline: Point[]; around: Cell[] }>();
  const shape = (cell: Cell) => {
    let entry = known.get(cell);
    if (!entry) known.set(cell, (entry = { outline: outlineOf(lattice, cell), around: around(base, cell) }));
    return entry;
  };
  const lattice: Lattice = {
    ...base,
    point,
    cellAt(p, near) {
      const cell = lattice.nearest(p, near);
      return cell && depths(shape(cell).outline, p).every((depth) => depth >= 0) ? cell : null;
    },
    nearest(p, near) {
      // Walk toward the point, always to the neighbour that is nearer. In a gap no neighbour is.
      let first = base.cellAt(p, near);
      // The cells were pushed, so the search begins where the point would be without that.
      if (first) first = base.cellAt(subtract(p, push(first)), near);
      if (!first) return null;
      const measured = (cell: Cell) => ({ cell, away: distance(closest(shape(cell).outline, p), p) });
      // Two distances that count as equal can still lead round in a circle, so no cell is visited twice.
      const seen = new Set<Cell>();
      for (let here = measured(first); ; ) {
        if (here.away === 0) return here.cell;
        seen.add(here.cell);
        // The name decides between the edges of a gap when both are equally far.
        const next = shape(here.cell).around
          .map(measured)
          .reduce((a, b) => (b.away < a.away - 1e-9 || (b.away < a.away + 1e-9 && b.cell < a.cell) ? b : a));
        if (seen.has(next.cell)) return here.cell;
        here = next;
      }
    },
  };
  return lattice;
}

/** Square to the lines of an axis, toward the higher ones. */
export function across(lattice: Lattice, axis: string): Point {
  const [x, y] = lattice.heading(axis);
  const normal: Point = [-y, x];
  const cell = lattice.cell(0, 0);
  const higher = around(lattice, cell).find((other) => lattice.lane(other, axis) > lattice.lane(cell, axis))!;
  const toward = dot(subtract(centreOf(lattice, higher), centreOf(lattice, cell)), normal);
  return toward < 0 ? scale(normal, -1) : normal;
}
