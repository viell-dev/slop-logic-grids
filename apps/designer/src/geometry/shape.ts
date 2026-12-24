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
/** Turns points clockwise around a middle, as they are seen on the sheet. */
export const turnedAround = ([x, y]: Point, degrees: number) => ([a, b]: Point): Point => {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return [x + (a - x) * c - (b - y) * s, y + (a - x) * s + (b - y) * c];
};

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

/** The sides that meet at a corner, of the cells around it that have a position. */
export function sidesAt(lattice: Lattice, corner: Corner): Side[] {
  return [...new Set(lattice.cells(corner).flatMap((cell) => sidesOf(lattice, cell).filter((side) => lattice.ends(side).includes(corner))))];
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

/** A point well inside of a run of slices, also when it goes round more than half of its cell. */
export function middleOfSlices(outline: readonly Point[], slices: readonly number[]): Point {
  if (slices.length === 2 * outline.length) return mean(outline);
  const points = sliceOutline(outline, slices[0]!, slices.at(-1)!);
  const [centre] = points as [Point];
  // Every slice is a triangle at the centre, and pulls by its size.
  let [x, y, whole] = [0, 0, 0];
  points.slice(1, -1).forEach((a, i) => {
    const b = points[i + 2]!;
    const size = (a[0] - centre[0]) * (b[1] - centre[1]) - (a[1] - centre[1]) * (b[0] - centre[0]);
    x += (centre[0] + a[0] + b[0]) * size;
    y += (centre[1] + a[1] + b[1]) * size;
    whole += 3 * size;
  });
  return [x / whole, y / whole];
}

/** How far a spot lies from the centre toward the end of its spoke. */
const SPOT = 0.6;

/** Where the spot of a cell toward one of its spokes lies. */
export const spotPoint = (outline: readonly Point[], spoke: number): Point => {
  const centre = mean(outline);
  return add(centre, scale(subtract(spokeEnd(outline, spoke), centre), SPOT));
};

/**
 * Where a place of a grid lies: the centre of a cell, the middle of a piece, a spot, the middle of a side, of half a side
 * or of a spoke, or a corner. Where a gap shows a side or a corner twice, the middle between them.
 */
export function pointOf(lattice: Lattice, place: Place): Point {
  const read = readPlace(place);
  switch (read?.kind) {
    case "cell": return centreOf(lattice, place);
    case "part": {
      const outline = outlineOf(lattice, read.cell);
      return middleOfSlices(outline, slicesFrom(read.first, read.last, 2 * outline.length));
    }
    case "spot": return spotPoint(outlineOf(lattice, read.cell), read.spoke);
    case "spoke": {
      const outline = outlineOf(lattice, read.cell);
      return middle(mean(outline), spokeEnd(outline, read.spoke));
    }
    case "corner": return mean(lattice.cells(place).filter((cell) => lattice.corners(cell).length).map((cell) => lattice.point(place, cell)));
    case "side": {
      const ends = lattice.ends(place);
      return mean(lattice.beside(place).flatMap((cell) => ends.map((corner) => lattice.point(corner, cell))));
    }
    case "half": {
      // A quarter of the way along the side from its end.
      const [near, far] = read.end === 0 ? lattice.ends(read.side) : lattice.ends(read.side).toReversed();
      return mean(lattice.beside(read.side).flatMap((cell) => [near, near, near, far].map((corner) => lattice.point(corner!, cell))));
    }
    default: throw new Error(`${place} is no place of a grid.`);
  }
}

/** The name of a run of slices, which is the cell itself when the run goes all the way round. */
export const runName = (cell: Cell, first: number, length: number, count: number): Place =>
  length === count ? cell : partName(cell, first, (first + length - 1) % count);

/** Whether a name is spelled as its grid would spell it and is a place there. Free points are not a place of a grid. */
export function isPlace(lattice: Lattice, place: Place): boolean {
  const read = readPlace(place);
  if (!read || read.kind === "free") return false;
  if (read.kind === "side" || read.kind === "corner") return lattice.valid(place);
  if (read.kind === "half") return lattice.valid(read.side);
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
