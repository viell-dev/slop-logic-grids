/**
 * The stops of Line: the centres of cells, the corners, or the middles of sides, and with Shift all three. Two stops that
 * touch are joined, also slantwise. Where the places of one sort meet only at a point, as the cells round a corner of a
 * square do, no stop lies near that point, so that a path through it goes straight across.
 */
import type { Draft } from "../document/document";
import type { Lattice } from "../geometry/lattice";
import { readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { closest, depths, distance, dot, pointOf, sidesOf, subtract } from "../geometry/shape";
import type { Decide } from "./steps";
import { traceStops } from "./stops";
import { Stroke } from "./stroke";
import { cellular, circleOf, remember, TOUCH, Walk, zeroOf, type Boundary, type Positions } from "./walk";

/** The sort of stop a line runs through. */
export type LineStop = "cell" | "corner" | "side";

/** How far from a point where places meet only there no stop lies, as a part of the cell's width. */
export const DIAGONAL = 0.28;

/** On an exact tie the name that sorts first wins. */
const first = (names: readonly string[]): string => names.reduce((a, b) => (b < a ? b : a));

/** Whether a place is a cell, a corner or a side, as a stop of a line. */
export function stopOf(place: Place): LineStop | null {
  const kind = readPlace(place)?.kind;
  return kind === "cell" || kind === "corner" || kind === "side" ? kind : null;
}

/**
 * The stops of one sort, told cell by cell. In a gap the pointer counts as on the line, at the same point along it, so a
 * cell takes nothing there.
 */
export function lineStops(lattice: Lattice, sort: LineStop): Positions {
  const shape = cellular(lattice);
  const named = remember((cell) => ({ corners: lattice.corners(cell), sides: sidesOf(lattice, cell) }));
  const shareSide = (a: Cell, b: Cell) => sidesOf(lattice, a).some((side) => lattice.beside(side).includes(b));
  // The corners where two of the places round them touch there only: cells that share no side, or sides of no one cell.
  const lonely = remember((cell) => named(cell).corners.map((corner) => {
    if (sort === "cell") return lattice.cells(corner).some((other) => other !== cell && lattice.corners(other).length > 0 && !shareSide(cell, other));
    if (sort === "corner") return false;
    const sides = lattice.cells(corner).flatMap((other) => sidesOf(lattice, other)).filter((side) => lattice.ends(side).includes(corner));
    return sides.some((one) => sides.some((two) => one !== two && !lattice.beside(one).some((cell) => lattice.beside(two).includes(cell))));
  }));
  // Corners or sides across from each other meet only in the centre of a cell with more than three of them.
  const centred = (cell: Cell) => sort !== "cell" && named(cell).corners.length > 3;

  const boundaries = remember((cell): Boundary[] => {
    const { outline, centre, width } = shape(cell);
    const radius = DIAGONAL * width;
    const all: Boundary[] = [];
    const depth = (i: number) => (p: Point) => depths(outline, p)[i]!;
    outline.forEach((a, i) => {
      if (lonely(cell)[i]) all.push(circleOf(a, radius));
      if (sort === "cell") return;
      const b = outline[(i + 1) % outline.length]!;
      const along = subtract(b, a);
      // Beyond a side the nearest point of the rim moves along it, and reaches the corners' room where it does on it.
      const share = radius / distance(a, b);
      for (const t of [0, share, 1 - share, 1]) all.push(zeroOf((p) => dot(subtract(p, a), along) / dot(along, along) - t));
      for (let j = i + 1; j < outline.length; j++) {
        const c = outline[j]!;
        all.push(sort === "corner" ? zeroOf((p) => distance(p, a) ** 2 - distance(p, c) ** 2) : zeroOf((p) => depth(i)(p) - depth(j)(p)));
      }
    });
    if (centred(cell)) all.push(circleOf(centre, radius));
    return all;
  });

  return {
    boundaries,
    at(cell, p) {
      const { outline, centre, width } = shape(cell);
      const { corners, sides } = named(cell);
      const radius = DIAGONAL * width;
      const inGap = Math.min(...depths(outline, p)) < 0;
      if (sort === "cell" && inGap) return null;
      const on = closest(outline, p);
      if (outline.some((corner, i) => lonely(cell)[i] && distance(on, corner) < radius)) return null;
      if (centred(cell) && !inGap && distance(p, centre) < radius) return null;
      if (sort === "cell") return cell;
      if (sort === "corner") {
        const away = outline.map((corner) => distance(on, corner));
        const least = Math.min(...away);
        return first(corners.filter((_, i) => away[i]! <= least + TOUCH));
      }
      const deep = depths(outline, on);
      const least = Math.min(...deep);
      return first(sides.filter((_, i) => deep[i]! <= least + TOUCH));
    },
  };
}

/** The cells that hold a stop: a cell itself, the cells round a corner, the two beside a side. */
function holders(lattice: Lattice, stop: Place): Cell[] {
  const sort = stopOf(stop);
  const cells = sort === "cell" ? [stop] : sort === "corner" ? lattice.cells(stop) : sort === "side" ? lattice.beside(stop) : [];
  return cells.filter((cell) => lattice.corners(cell).length > 0);
}

/**
 * Whether two stops that follow each other are joined: cells that touch, also at a corner only, and otherwise stops of
 * one cell, or sides that meet at a corner.
 */
export function linked(lattice: Lattice, a: Place, b: Place): boolean {
  if (a === b) return false;
  const [one, two] = [stopOf(a), stopOf(b)];
  if (one === "cell" && two === "cell") return lattice.corners(a).some((corner) => lattice.corners(b).includes(corner));
  if (one === "side" && two === "side" && lattice.ends(a).some((corner) => lattice.ends(b).includes(corner))) return true;
  const cells = holders(lattice, b);
  return holders(lattice, a).some((cell) => cells.includes(cell));
}

/** The stops joined to one, of its own sort, or with Shift of every sort, for the keyboard's cursor. */
export function stopsBeside(lattice: Lattice, stop: Place, fine: boolean): Place[] {
  const cells = holders(lattice, stop);
  const near = [...new Set(cells.flatMap((cell) => [...lattice.corners(cell).flatMap((corner) => lattice.cells(corner)), cell]))]
    .filter((cell) => lattice.corners(cell).length > 0);
  const all = new Set<Place>([
    ...near,
    ...near.flatMap((cell) => lattice.corners(cell)),
    ...near.flatMap((cell) => sidesOf(lattice, cell)),
  ]);
  return [...all].filter((other) => (fine || stopOf(other) === stopOf(stop)) && linked(lattice, stop, other)).sort();
}

/** Where a stop lies. In a gap that is the middle between its edges. */
export const linePoint = (lattice: Lattice, stop: Place): Point => pointOf(lattice, stop);

/**
 * Traces a line from stop to stop. Each stop that the pointer reaches from one it is joined to draws the stretch between
 * them. With Shift the stops of a border trace with Shift count, of every sort, so one line can run through cells,
 * corners and middles.
 */
export function lineStroke(
  draft: Draft,
  lattice: Lattice,
  press: Point,
  sort: LineStop,
  shift: boolean,
  draw: (from: Place, to: Place, decide: Decide) => void,
): Stroke {
  const near = lattice.cellAt(press) ?? undefined;
  const walks = { plain: new Walk(lattice, lineStops(lattice, sort), near), fine: new Walk(lattice, traceStops(lattice, true), near) };
  return new Stroke(draft, walks, press, shift, (steps, stop) => {
    steps.arrive(stop, (from) => {
      if (from !== undefined && linked(lattice, from, stop)) draw(from, stop, steps.decide);
    });
  });
}
