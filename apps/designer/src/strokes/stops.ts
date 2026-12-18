/** The stops of a border trace: the corners and the middles of sides, and with Shift the centres of cells. */
import type { Lattice } from "../geometry/lattice";
import { halfName, spokeName, type Cell, type Corner, type Place, type Point, type Side } from "../geometry/names";
import { closest, cross, depths, distance, pointOf, sidesOf, subtract } from "../geometry/shape";
import { along, cellular, remember, TOUCH, zeroOf, type Boundary, type Positions } from "./walk";

/** How near to a side a trace still follows it, as a part of the cell's width. */
const REACH = 0.35;
/** The same with Shift. Further in the corners and the centre count. */
const FINE_REACH = 0.2;
/** How much of a side belongs to the corner at each of its ends, as a part of its length. */
const CORNER = 0.35;
/** How far out from the centre a corner counts with Shift, as a part of the way there. */
const HALFWAY = 0.5;

/**
 * How far a point is from the line between a side's end and the centre, counted towards the side. With Shift the
 * middle of a side counts only nearer to the side than to these lines, so that a cut from a sharp corner to the
 * centre does not catch the middle of a side when the hand runs a little beside it.
 */
function spokeDepths(a: Point, b: Point, centre: Point): [(p: Point) => number, (p: Point) => number] {
  const from = (end: Point, sign: number) => (p: Point) => (sign * cross(subtract(centre, end), subtract(p, end))) / distance(centre, end);
  return [from(a, -1), from(b, 1)];
}

/**
 * How far out toward a corner a point of a cell is: 0 at the centre, 1 at the corner, and the same everywhere along the way
 * from the corner before it to the one after it. Past the half the corner counts, and not the centre. In a cell with
 * equal sides that is whichever of the two is nearer. In a long one, such as a slot for words, a corner can be nearer than
 * the centre to a point in the middle between two sides, where a straight cut has to pass.
 */
function shareOf(outline: readonly Point[], centre: Point, i: number): (p: Point) => number {
  const n = outline.length;
  const along = subtract(outline[(i + 1) % n]!, outline[(i + n - 1) % n]!);
  const whole = cross(along, subtract(outline[i]!, centre));
  return (p) => cross(along, subtract(p, centre)) / whole;
}

export function traceStops(lattice: Lattice, fine: boolean): Positions {
  const shape = cellular(lattice);
  const named = remember((cell) => ({ corners: lattice.corners(cell), sides: sidesOf(lattice, cell) }));
  const reach = fine ? FINE_REACH : REACH;

  const boundaries = remember((cell) => {
    const { outline, centre, width } = shape(cell);
    const depth = (i: number) => (p: Point) => depths(outline, p)[i]!;
    const shares = outline.map((_, i) => shareOf(outline, centre, i));
    const all: Boundary[] = [];
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]!;
      all.push(zeroOf((p) => depth(i)(p) - reach * width));
      for (const share of [CORNER, 1 - CORNER]) all.push(zeroOf((p) => along(a, b, p) - share));
      for (let j = i + 1; j < outline.length; j++) all.push(zeroOf((p) => depth(i)(p) - depth(j)(p)));
      if (!fine) return;
      for (const spoke of spokeDepths(a, b, centre)) all.push(zeroOf((p) => depth(i)(p) - spoke(p)));
      all.push(zeroOf((p) => shares[i]!(p) - HALFWAY));
      for (let j = i + 1; j < outline.length; j++) all.push(zeroOf((p) => shares[i]!(p) - shares[j]!(p)));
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
        const shares = [HALFWAY, ...outline.map((_, i) => shareOf(outline, centre, i)(on))];
        const most = Math.max(...shares);
        return first([cell, ...corners].filter((_, i) => shares[i]! >= most - TOUCH));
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

export function linkOf(lattice: Lattice, from: string, to: string, fine = false): Link {
  // A stop met again is no step, and a side is not its own neighbour.
  if (from === to) return null;
  const [a, b] = [kindOfStop(from), kindOfStop(to)];
  // With Shift the middle of a side is a stop like a corner, so a border can end there or turn into a cut.
  const [side, corner] = a === "side" && b === "corner" ? [from, to] : a === "corner" && b === "side" ? [to, from] : [null, null];
  if (side && corner) {
    const end = lattice.ends(side).indexOf(corner);
    if (end < 0) return null;
    if (fine) return { draws: halfName(side, end === 0 ? 0 : 1) };
    return a === "side" ? { draws: side } : null;
  }
  // Only a way round a cell goes from corner to corner, along the side between them.
  if (a === "corner" && b === "corner") {
    const side = lattice.cells(from).flatMap((cell) => sidesOf(lattice, cell)).find((one) => lattice.ends(one).includes(to) && lattice.ends(one).includes(from));
    return side ? { draws: side } : null;
  }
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

/**
 * The stops that a trace passes going round a cell where it waited inside the cell and comes out at a place of its rim
 * that does not touch the one it went in from, so that a line once begun stays one line. Round the rim it passes corners
 * and the middles of sides alike, so that going back over a side it has just drawn takes that side back.
 *
 * It goes the shorter way, and of two equal ways the one past the corner whose name sorts first. The way depends on the
 * two places alone, so the way back between them is the same way in reverse and takes it all back.
 */
export function roundabout(lattice: Lattice, from: string, to: string): string[] {
  const [a, b] = [kindOfStop(from), kindOfStop(to)];
  if (from === to || a === "centre" || b === "centre") return [];
  for (const cell of a === "corner" ? lattice.cells(from) : lattice.beside(from as Side)) {
    const corners = lattice.corners(cell);
    const sides = sidesOf(lattice, cell);
    // Round the rim, corner k comes before side k, which runs from corner k to corner k + 1.
    const rim = corners.flatMap((corner, k) => [corner, sides[k]!]);
    const [i, j] = [rim.indexOf(from), rim.indexOf(to)];
    if (i < 0 || j < 0) continue;
    const n = rim.length;
    const way = (step: number) => {
      const passed: string[] = [];
      for (let k = (i + step + n) % n; k !== j; k = (k + step + n) % n) passed.push(rim[k]!);
      return passed;
    };
    const [ahead, behind] = [way(1), way(-1)];
    // Neighbours on the rim need no way round.
    if (!ahead.length || !behind.length) return [];
    if (ahead.length !== behind.length) return ahead.length < behind.length ? ahead : behind;
    const least = (passed: string[]) => passed.filter((stop) => kindOfStop(stop) === "corner").sort()[0]!;
    return least(ahead) < least(behind) ? ahead : behind;
  }
  return [];
}

/** Whether a stop is a corner, where a trace has begun a line. */
export const isCorner = (stop: string): boolean => kindOfStop(stop) === "corner";

function kindOfStop(name: string): "corner" | "side" | "centre" {
  const letter = name[name.indexOf("/") + 1];
  return letter === "v" ? "corner" : letter === "e" ? "side" : "centre";
}

/** Where a stop lies. In a gap that is the middle between its edges. */
export const stopPoint = (lattice: Lattice, stop: string): Point => pointOf(lattice, stop);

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
