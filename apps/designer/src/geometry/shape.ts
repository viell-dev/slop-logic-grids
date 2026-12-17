/** What can be said about a cell of any kind from its corners alone. */
import type { Lattice } from "./lattice";
import { partName, readPlace, type Cell, type Corner, type Place, type Point, type Side } from "./names";

export const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
export const subtract = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Point, by: number): Point => [a[0] * by, a[1] * by];
export const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];
/** Positive when the second way turns clockwise from the first. */
export const cross = (a: Point, b: Point): number => a[0] * b[1] - a[1] * b[0];
export const distance = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

export function mean(points: readonly Point[]): Point {
  const sum = points.reduce(add, [0, 0]);
  return scale(sum, 1 / points.length);
}

export const outlineOf = (lattice: Lattice, cell: Cell): Point[] =>
  lattice.corners(cell).map((corner) => lattice.point(corner, cell));

export const centreOf = (lattice: Lattice, cell: Cell): Point => mean(outlineOf(lattice, cell));

/** The sides of a cell, the first one running from its first corner to its second. */
export function sidesOf(lattice: Lattice, cell: Cell): Side[] {
  const corners = lattice.corners(cell);
  return corners.map((corner, i) => lattice.side(corner, corners[(i + 1) % corners.length]!)!);
}

/** The cell on the other side, if there is one. */
export const across = (lattice: Lattice, cell: Cell, side: Side): Cell | null =>
  lattice.beside(side).find((other) => other !== cell) ?? null;

/** How far a point lies inside of each side of a convex outline. Negative is outside. */
export function depths(outline: readonly Point[], p: Point): number[] {
  return outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    return cross(subtract(b, a), subtract(p, a)) / distance(a, b);
  });
}

/** The widest circle that fits in a cell. The distances of all tools are fractions of it. */
export function widthOf(lattice: Lattice, cell: Cell): number {
  const outline = outlineOf(lattice, cell);
  return 2 * Math.min(...depths(outline, mean(outline)));
}

/** The point of a convex outline that lies closest, which is the point itself inside of it. */
export function closest(outline: readonly Point[], p: Point): Point {
  if (depths(outline, p).every((depth) => depth >= 0)) return p;
  let best: Point = p;
  let least = Infinity;
  outline.forEach((a, i) => {
    const along = subtract(outline[(i + 1) % outline.length]!, a);
    const t = Math.min(1, Math.max(0, dot(subtract(p, a), along) / dot(along, along)));
    const candidate = add(a, scale(along, t));
    const away = distance(candidate, p);
    if (away < least) [best, least] = [candidate, away];
  });
  return best;
}

// Spokes run from the centre. Even ones go to corners and odd ones to the middles of sides. Slice i lies between
// spokes i and i + 1.

export const slicesOf = (lattice: Lattice, cell: Cell): number => 2 * lattice.corners(cell).length;

/** Where a spoke meets the outline of its cell. */
export function spokeEnd(outline: readonly Point[], spoke: number): Point {
  const a = outline[(spoke >> 1) % outline.length]!;
  return spoke % 2 === 0 ? a : middle(a, outline[((spoke >> 1) + 1) % outline.length]!);
}

/** The slices of a run that may pass zero, in order. */
export function slicesFrom(first: number, last: number, count: number): number[] {
  const length = ((last - first + count) % count) + 1;
  return Array.from({ length }, (_, i) => (first + i) % count);
}

/** The outline of a run of slices: the whole cell, or the centre and then along the rim. */
export function sliceOutline(outline: readonly Point[], first: number, last: number): Point[] {
  const count = 2 * outline.length;
  const slices = slicesFrom(first, last, count);
  if (slices.length === count) return [...outline];
  return [mean(outline), ...slices.map((slice) => spokeEnd(outline, slice)), spokeEnd(outline, last + 1)];
}

/** The name of a run of slices, which is the cell itself when the run goes all the way round. */
export const runName = (cell: Cell, first: number, length: number, count: number): Place =>
  length === count ? cell : partName(cell, first, (first + length - 1) % count);

/** Whether a name is spelled as its grid would spell it and is a place there. Free points are not a place of a grid. */
export function isPlace(lattice: Lattice, place: Place): boolean {
  const read = readPlace(place);
  if (!read || read.kind === "free") return false;
  if (read.kind === "side" || read.kind === "corner") return lattice.valid(place);
  if (!lattice.valid(read.cell)) return false;
  if (read.kind === "cell") return true;
  const count = slicesOf(lattice, read.cell);
  // A clue of a line that is gone for now has no corners to count.
  const below = (spoke: number) => spoke >= 0 && spoke < (count || 8);
  if (read.kind !== "part") return below(read.spoke);
  return below(read.first) && below(read.last) && slicesFrom(read.first, read.last, count || 8).length < (count || 8);
}

/** The cells that touch one of a cell's corners, and the cell itself. */
export function around(lattice: Lattice, cell: Cell): Cell[] {
  return [...new Set([cell, ...lattice.corners(cell).flatMap((corner: Corner) => lattice.cells(corner))])];
}
