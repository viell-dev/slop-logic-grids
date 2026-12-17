/** The stops of a border trace: the corners and the middles of sides, and with Shift the centres of cells. */
import type { Lattice } from "../geometry/lattice";
import { spokeName, type Cell, type Corner, type Place, type Point, type Side } from "../geometry/names";
import { centreOf, closest, cross, depths, distance, mean, sidesOf, subtract } from "../geometry/shape";
import { along, cellular, remember, TOUCH, zeroOf, type Boundary, type Positions } from "./walk";

/** How near to a side a trace still follows it, as a part of the cell's width. */
const REACH = 0.35;
/** The same with Shift. Further in the corners and the centre count. */
const FINE_REACH = 0.2;
/** How much of a side belongs to the corner at each of its ends, as a part of its length. */
const CORNER = 0.35;

/**
 * How far a point is from the line between a side's end and the centre, counted towards the side. With Shift the
 * middle of a side counts only nearer to the side than to these lines, so that a cut from a sharp corner to the
 * centre does not catch the middle of a side when the hand runs a little beside it.
 */
function spokeDepths(a: Point, b: Point, centre: Point): [(p: Point) => number, (p: Point) => number] {
  const from = (end: Point, sign: number) => (p: Point) => (sign * cross(subtract(centre, end), subtract(p, end))) / distance(centre, end);
  return [from(a, -1), from(b, 1)];
}

export function traceStops(lattice: Lattice, fine: boolean): Positions {
  const shape = cellular(lattice);
  const named = remember((cell) => ({ corners: lattice.corners(cell), sides: sidesOf(lattice, cell) }));
  const reach = fine ? FINE_REACH : REACH;

  const boundaries = remember((cell) => {
    const { outline, centre, width } = shape(cell);
    const depth = (i: number) => (p: Point) => depths(outline, p)[i]!;
    const nearer = (a: Point, b: Point) => zeroOf((p) => distance(p, a) ** 2 - distance(p, b) ** 2);
    const all: Boundary[] = [];
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]!;
      all.push(zeroOf((p) => depth(i)(p) - reach * width));
      for (const share of [CORNER, 1 - CORNER]) all.push(zeroOf((p) => along(a, b, p) - share));
      for (let j = i + 1; j < outline.length; j++) all.push(zeroOf((p) => depth(i)(p) - depth(j)(p)));
      if (!fine) return;
      for (const spoke of spokeDepths(a, b, centre)) all.push(zeroOf((p) => depth(i)(p) - spoke(p)));
      all.push(nearer(a, centre));
      for (let j = i + 1; j < outline.length; j++) all.push(nearer(a, outline[j]!));
    });
    return all;
  });

  return {
    boundaries,
    at(cell, p) {
      const { outline, centre, width } = shape(cell);
      const { corners, sides } = named(cell);
      // In a gap the pointer counts as on the line, at the same point along it.
      const on = closest(outline, p);
      const deep = depths(outline, on);
      const least = Math.min(...deep);
      const near = first(sides.filter((_, i) => deep[i]! <= least + TOUCH));
      const inner = () => {
        const away = [distance(on, centre), ...outline.map((corner) => distance(on, corner))];
        const nearest = Math.min(...away);
        return first([cell, ...corners].filter((_, i) => away[i]! <= nearest + TOUCH));
      };
      if (least > reach * width) return fine ? inner() : null;
      const i = sides.indexOf(near);
      const [a, b] = [outline[i]!, outline[(i + 1) % outline.length]!];
      const t = along(a, b, on);
      if (t <= CORNER) return corners[i]!;
      if (t >= 1 - CORNER) return corners[(i + 1) % corners.length]!;
      if (fine && spokeDepths(a, b, centre).some((spoke) => spoke(on) < least - TOUCH)) return inner();
      return near;
    },
  };
}

/** On an exact tie the name that sorts first wins. */
const first = (names: readonly string[]): string => names.reduce((a, b) => (b < a ? b : a));

/** What lies between two stops that follow each other: something to draw, a corner that was cut short, or nothing. */
export type Link = { draws: Place } | { passes: Corner } | null;

export function linkOf(lattice: Lattice, from: string, to: string): Link {
  const [a, b] = [kindOfStop(from), kindOfStop(to)];
  if (a === "side" && b === "corner") return lattice.ends(from as Side).includes(to) ? { draws: from } : null;
  if (a === "side" && b === "side") {
    const shared = lattice.ends(from as Side).filter((corner) => lattice.ends(to as Side).includes(corner));
    return shared.length ? { passes: first(shared) } : null;
  }
  const [cell, other] = a === "centre" ? [from, to] : b === "centre" ? [to, from] : [null, null];
  if (!cell || kindOfStop(other!) === "centre") return null;
  const spoke = kindOfStop(other!) === "corner"
    ? 2 * lattice.corners(cell as Cell).indexOf(other!)
    : 2 * sidesOf(lattice, cell as Cell).indexOf(other!) + 1;
  return spoke < 0 ? null : { draws: spokeName(cell as Cell, spoke) };
}

function kindOfStop(name: string): "corner" | "side" | "centre" {
  const letter = name[name.indexOf("/") + 1];
  return letter === "v" ? "corner" : letter === "e" ? "side" : "centre";
}

/** Where a stop lies. In a gap that is the middle between its edges. */
export function stopPoint(lattice: Lattice, stop: string): Point {
  const kind = kindOfStop(stop);
  if (kind === "centre") return centreOf(lattice, stop);
  if (kind === "corner") return mean(lattice.cells(stop).filter((cell) => lattice.corners(cell).length).map((cell) => lattice.point(stop, cell)));
  const ends = lattice.ends(stop);
  return mean(lattice.beside(stop).flatMap((cell) => ends.map((corner) => lattice.point(corner, cell))));
}

/** The stops that the keyboard can go to from one: the next corners, or with Shift every stop that is linked to it. */
export function stopsFrom(lattice: Lattice, stop: string, fine: boolean): string[] {
  const kind = kindOfStop(stop);
  if (kind === "side") return fine ? [...lattice.beside(stop), ...lattice.ends(stop)] : lattice.ends(stop);
  if (kind === "centre") return fine ? [...sidesOf(lattice, stop), ...lattice.corners(stop)] : lattice.corners(stop);
  const cells = lattice.cells(stop).filter((cell) => lattice.corners(cell).length);
  const sides = [...new Set(cells.flatMap((cell) => sidesOf(lattice, cell)))].filter((side) => lattice.ends(side).includes(stop)).sort();
  return fine ? [...cells, ...sides] : sides.flatMap((side) => lattice.ends(side).filter((corner) => corner !== stop));
}

/** What a stop is called while cutting. */
export const STOP_WORDS = { corner: "corner", side: "middle", centre: "centre" } as const;
export const stopWord = (stop: string): string => STOP_WORDS[kindOfStop(stop)];
