/** The pieces that cuts make of a cell. A cut is a border on spokes of the cell, and always goes through the centre. */
import type { Lattice } from "../geometry/lattice";
import { spokeName, type Cell, type Place, type Point } from "../geometry/names";
import { centreOf, cross, outlineOf, runName, slicesOf, spokeEnd, subtract } from "../geometry/shape";
import { keyOf, type Key } from "./design";

/** Whether a border is drawn along a spoke. */
export type Divides = (cell: Cell, spoke: number) => boolean;

/** The cuts that the borders of one or two drawings make. */
export const cutsIn = (drawings: readonly { has(key: Key): boolean }[]): Divides => (cell, spoke) => {
  const key = keyOf("border", spokeName(cell, spoke));
  for (const marks of drawings) if (marks.has(key)) return true;
  return false;
};

/** The spokes of a cell that divide it, in order. One spoke alone divides nothing. */
export function cutsOf(lattice: Lattice, divides: Divides, cell: Cell): number[] {
  const count = slicesOf(lattice, cell);
  const cuts: number[] = [];
  for (let spoke = 0; spoke < count; spoke++) if (divides(cell, spoke)) cuts.push(spoke);
  return cuts.length < 2 ? [] : cuts;
}

/** How near to a spoke a point counts as on it, which rounding must not decide. */
const ON = 1e-9;

/** The slice of a cell that a point of it lies in. A point on a spoke belongs to the slice after it. */
export function sliceAt(outline: readonly Point[], centre: Point, p: Point): number {
  const way = subtract(p, centre);
  const count = 2 * outline.length;
  const spokes = Array.from({ length: count }, (_, i) => subtract(spokeEnd(outline, i), centre));
  const slice = spokes.findIndex((spoke, i) => cross(spoke, way) >= -ON && cross(way, spokes[(i + 1) % count]!) > ON);
  return Math.max(0, slice);
}

/** The piece of a cell that a point of it lies in: the run of slices between two cuts, or the whole cell. */
export function pieceAt(lattice: Lattice, divides: Divides, cell: Cell, p: Point): Place {
  const cuts = cutsOf(lattice, divides, cell);
  if (!cuts.length) return cell;
  const count = slicesOf(lattice, cell);
  const slice = sliceAt(outlineOf(lattice, cell), centreOf(lattice, cell), p);
  const first = cuts.findLast((spoke) => spoke <= slice) ?? cuts.at(-1)!;
  const next = cuts.find((spoke) => spoke > slice) ?? cuts[0]!;
  return runName(cell, first, (next - first + count) % count, count);
}

/** The part of a cell between its centre and the side that a point of it is nearest to. */
export function wedgeAt(lattice: Lattice, cell: Cell, p: Point): Place {
  const outline = outlineOf(lattice, cell);
  const slice = sliceAt(outline, centreOf(lattice, cell), p);
  return runName(cell, slice - (slice % 2), 2, 2 * outline.length);
}

/** Every piece of a cell, which is the cell itself while it is whole. */
export function piecesOf(lattice: Lattice, divides: Divides, cell: Cell): Place[] {
  const count = slicesOf(lattice, cell);
  const cuts = cutsOf(lattice, divides, cell);
  if (!cuts.length) return [cell];
  return cuts.map((first, i) => runName(cell, first, (cuts[(i + 1) % cuts.length]! - first + count) % count, count));
}
