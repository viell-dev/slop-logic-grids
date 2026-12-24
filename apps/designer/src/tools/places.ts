/**
 * Where Text and Symbol land, and how the caret of Text moves on: the places under the pointer, the next place in the
 * writing direction, and the start of the next line. Nothing here looks inside a name; the lattice of the grid answers.
 */
import { cutsOf, pieceAt, piecesOf, type Divides } from "../document/pieces";
import { nearestTowards, SLANTED } from "../geometry/arrows";
import type { Field } from "../geometry/fields";
import type { Direction, Lattice } from "../geometry/lattice";
import { readPlace, spotName, type Cell, type Place, type Point } from "../geometry/names";
import { around, closest, cross, depths, distance, dot, outlineOf, pointOf, scale, sidesOf, spokeEnd, spotPoint, subtract } from "../geometry/shape";
import { cellular, circleOf, remember, TOUCH, zeroOf, type Boundary, type Positions } from "../strokes/walk";

/**
 * Which places Text and Symbol land on. Auto takes the corner, the side or the cell that the pointer is nearest to. Free is
 * the very point of the sheet, which belongs to no cell.
 */
export type Lands = "auto" | "cell" | "side" | "corner" | "spot" | "piece" | "free";

/** Whether the next mark lands free: always with Alt, and with Free unless Shift asks for a spot. */
export const landsFree = (lands: Lands, { alt, shift }: { alt: boolean; shift: boolean }): boolean => alt || (lands === "free" && !shift);

/** How near to a corner or a side Auto lands there, as parts of the cell's width. */
const CORNER = 0.22;
const SIDE = 0.2;

/** On an exact tie the name that sorts first wins. */
const first = (names: readonly string[]): string => names.reduce((a, b) => (b < a ? b : a));

/**
 * The places of Text and Symbol, told cell by cell, so that a drag passes them as Fill passes cells. Where the pointer lies in a gap
 * it counts as on the line, at the same point along it. A line is no cell, piece or spot, so those take nothing there, as
 * Fill takes nothing there: the sides and corners of a gap have the same names on both banks, and a cell does not. For Free
 * they are those of Auto, which the right button and the cursor of the keyboard go by.
 */
export function landingPlaces(lattice: Lattice, divides: Divides, lands: Lands, shift: boolean): Positions {
  const shape = cellular(lattice);
  const named = remember((cell) => ({ corners: lattice.corners(cell), sides: sidesOf(lattice, cell) }));
  const spots = remember((cell) => shape(cell).outline.flatMap((_, i) => [2 * i, 2 * i + 1]).map((spoke) => spotPoint(shape(cell).outline, spoke)));
  const kind: Lands = shift ? "spot" : lands;

  const boundaries = remember((cell): Boundary[] => {
    const { outline, centre, width } = shape(cell);
    const all: Boundary[] = [];
    const nearer = (a: Point, b: Point) => zeroOf((p) => distance(p, a) ** 2 - distance(p, b) ** 2);
    const depth = (i: number) => (p: Point) => depths(outline, p)[i]!;
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]!;
      // Where the nearest point of the rim moves from a side to a corner, outside the cell.
      all.push(zeroOf((p) => dot(subtract(p, a), subtract(b, a))), zeroOf((p) => dot(subtract(p, b), subtract(a, b))));
      for (let j = i + 1; j < outline.length; j++) all.push(zeroOf((p) => depth(i)(p) - depth(j)(p)), nearer(a, outline[j]!));
      if (kind === "auto") {
        all.push(circleOf(a, CORNER * width), zeroOf((p) => depth(i)(p) - SIDE * width));
        // Beyond a side the corners reach as far along it as they do on it.
        const along = subtract(b, a);
        const share = (CORNER * width) / distance(a, b);
        for (const t of [share, 1 - share]) all.push(zeroOf((p) => dot(subtract(p, a), along) / dot(along, along) - t));
      }
    });
    if (kind === "spot") {
      const points = spots(cell);
      points.forEach((p, i) => points.slice(i + 1).forEach((q) => all.push(nearer(p, q))));
    }
    for (const spoke of cutsOf(lattice, divides, cell)) all.push(sideOfSpoke(outline, centre, spoke));
    return all;
  });

  return {
    boundaries,
    at(cell, p) {
      const { outline, width } = shape(cell);
      const { corners, sides } = named(cell);
      const on = closest(outline, p);
      const nearestCorner = () => {
        const away = outline.map((corner) => distance(on, corner));
        const least = Math.min(...away);
        return { corner: first(corners.filter((_, i) => away[i]! <= least + TOUCH)), away: least };
      };
      const nearestSide = () => {
        const deep = depths(outline, on);
        const least = Math.min(...deep);
        return { side: first(sides.filter((_, i) => deep[i]! <= least + TOUCH)), depth: least };
      };
      const piece = () => pieceAt(lattice, divides, cell, on);
      const inGap = Math.min(...depths(outline, p)) < 0;
      switch (kind) {
        case "corner": return nearestCorner().corner;
        case "side": return nearestSide().side;
        case "cell": return inGap ? null : cell;
        // A cell that is not cut is a piece of its own.
        case "piece": return inGap ? null : piece();
        case "spot": {
          if (inGap) return null;
          const points = spots(cell);
          const away = points.map((point) => distance(point, on));
          const least = Math.min(...away);
          return first(points.flatMap((_, spoke) => (away[spoke]! <= least + TOUCH ? [spotName(cell, spoke)] : [])));
        }
        default: {
          const corner = nearestCorner();
          if (corner.away <= CORNER * width) return corner.corner;
          const side = nearestSide();
          return side.depth <= SIDE * width ? side.side : piece();
        }
      }
    },
  };
}

const sideOfSpoke = (outline: readonly Point[], centre: Point, spoke: number): Boundary => {
  const end = spokeEnd(outline, spoke);
  return zeroOf((p) => cross(subtract(end, centre), subtract(p, centre)));
};

/**
 * A writing direction: along a line of cells, one way or the other. Where no line runs a slanted way, as across the
 * corners of squares, each step also goes one cell along a second line, so that the way goes from cell to cell across
 * their corner.
 */
export interface Way { axis: string; dir: Direction; then?: { axis: string; dir: Direction } }

/** That direction on the sheet, one unit long. */
export const headingOf = (lattice: Lattice, { axis, dir, then }: Way): Point => {
  const [x, y] = lattice.heading(axis);
  if (!then) return [x * dir, y * dir];
  const [u, v] = lattice.heading(then.axis);
  const sum: Point = [x * dir + u * then.dir, y * dir + v * then.dir];
  return scale(sum, 1 / Math.hypot(...sum));
};

/** One step along a way: to the next cell of its line, or of a slanted way the cell across the corner. */
export function stepAlong(lattice: Lattice, cell: Cell, way: Way): { cell: Cell; way: Way } | null {
  const one = lattice.step(cell, way.axis, way.dir);
  if (!one || !way.then) return one && { cell: one.cell, way: { axis: one.axis, dir: one.dir } };
  const two = lattice.step(one.cell, way.then.axis, way.then.dir);
  return two && { cell: two.cell, way: { axis: one.axis, dir: one.dir, then: { axis: two.axis, dir: two.dir } } };
}

/**
 * Every way that typing can go: along each line, both ways, and slantwise across corners, a step along two lines at once,
 * where no line runs within 37° of that way. Squares have four such ways. On triangles a line runs near every slant. Clues
 * go along their line or from line to line, also where those are slanted.
 */
export function waysOf(lattice: Lattice): Way[] {
  const along = lattice.axes.flatMap((axis): Way[] => [{ axis, dir: 1 }, { axis, dir: -1 }]);
  if (lattice.reads !== undefined) return along;
  const slants = along.flatMap((a, i) => along.slice(i).filter((b) => b.axis !== a.axis).map((b): Way => ({ ...a, then: b })));
  const lonely = (way: Way) => along.every((line) => dot(headingOf(lattice, line), headingOf(lattice, way)) < SLANTED - 1e-9);
  return [...along, ...slants.filter(lonely)];
}

/** Along each line, the way that runs down, or else right. */
export function turnsOf(lattice: Lattice): Way[] {
  return lattice.axes.map((axis) => {
    const [x, y] = lattice.heading(axis);
    return { axis, dir: y > 1e-9 || (Math.abs(y) <= 1e-9 && x > 0) ? 1 : -1 };
  });
}

/**
 * The way that typing goes first, the way the interface reads: right where a line runs right, otherwise the first of the
 * turns. Clues read along their line.
 */
export function firstWay(lattice: Lattice): Way {
  const ways = turnsOf(lattice);
  const { reads } = lattice;
  return ways.find((way) => (reads === undefined ? headingOf(lattice, way)[0] > 1 - 1e-9 : way.axis === reads)) ?? ways[0]!;
}

/** The way that runs most nearly the way of an arrow: along a line, or slantwise across corners. Of two equally near, the first. */
export function wayOfArrow(lattice: Lattice, arrow: Point): Way {
  let best: Way = firstWay(lattice);
  let most = -Infinity;
  for (const way of waysOf(lattice)) {
    const along = dot(headingOf(lattice, way), arrow);
    if (along > most + 1e-9) [best, most] = [way, along];
  }
  return best;
}

/** The way that runs within 37° of a slanted way, along a line or across corners, or null where none does. */
export function wayOfSlant(lattice: Lattice, slant: Point): Way | null {
  const way = wayOfArrow(lattice, slant);
  return dot(headingOf(lattice, way), slant) >= SLANTED - 1e-9 ? way : null;
}

/** The cell a place belongs to, for moving it along a line: the cell itself, the cell of a part, or a cell beside it. */
export function cellOfPlace(field: Field, place: Place): Cell | null {
  const read = readPlace(place);
  const { lattice } = field;
  const pick = (cells: Cell[]) => cells.find((cell) => field.cells.has(cell)) ?? cells.toSorted()[0] ?? null;
  switch (read?.kind) {
    case "cell": return place;
    case "part": case "spot": case "spoke": return read.cell;
    case "side": return pick(lattice.beside(place).filter((cell) => lattice.corners(cell).length));
    case "corner": return pick(lattice.cells(place).filter((cell) => lattice.corners(cell).length));
    default: return null;
  }
}

/**
 * The pieces of a cell in the order typing meets them: the one furthest back in the writing direction first. Where two
 * are as far along, in reading order: from the top, and from the left where two are as high.
 */
export function piecesAlong(lattice: Lattice, divides: Divides, cell: Cell, way: Way): Place[] {
  const heading = headingOf(lattice, way);
  return piecesOf(lattice, divides, cell)
    .map((piece) => ({ piece, at: pointOf(lattice, piece) }))
    .map((one) => ({ ...one, along: dot(one.at, heading) }))
    .sort((a, b) => {
      if (Math.abs(a.along - b.along) > 1e-6) return a.along - b.along;
      return Math.abs(a.at[1] - b.at[1]) > 1e-6 ? a.at[1] - b.at[1] : a.at[0] - b.at[0];
    })
    .map(({ piece }) => piece);
}

/** The same sort of place on another cell, or null when it cannot lie there, as a corner of an upright triangle on a hanging one. */
function carried(field: Field, divides: Divides, place: Place, from: Cell, to: Cell, way: Way): Place | null {
  const { lattice } = field;
  const read = readPlace(place);
  if (read?.kind === "cell" || read?.kind === "part") {
    // Typing from cell to cell lands on the first piece of a cut one that it meets.
    return piecesAlong(lattice, divides, to, way)[0] ?? to;
  }
  if (read?.kind === "spot") {
    const cell = lattice.shift(read.cell, from, to);
    return cell === null ? null : spotName(cell, read.spoke);
  }
  return lattice.shift(place, from, to);
}

/**
 * How far beyond the printed cells a line is followed before it counts as ended, and how many steps along a line can
 * stay within that reach.
 */
function boundsOf(field: Field): { lanes: Map<string, [number, number]>; steps: number } {
  const lanes = new Map<string, [number, number]>();
  let steps = 4;
  for (const axis of field.lattice.axes) {
    let [low, high] = [Infinity, -Infinity];
    for (const cell of field.cells) {
      const lane = field.lattice.lane(cell, axis);
      [low, high] = [Math.min(low, lane), Math.max(high, lane)];
    }
    lanes.set(axis, [low, high]);
    // On triangles a step along a line crosses another line every second time.
    steps += 2 * (high - low + 3);
  }
  return { lanes, steps };
}
const bounds = new WeakMap<Field, ReturnType<typeof boundsOf>>();

function knownBounds(field: Field): ReturnType<typeof boundsOf> {
  let known = bounds.get(field);
  if (!known) bounds.set(field, (known = boundsOf(field)));
  return known;
}

/** How many steps along a line can be taken before it has certainly left the printed cells. */
const stepsAlong = (field: Field): number => knownBounds(field).steps;

/** Whether a cell lies within the reach of the printed cells along every line. */
function inReach(field: Field, cell: Cell): boolean {
  const known = knownBounds(field);
  return field.lattice.axes.every((axis) => {
    const [low, high] = known.lanes.get(axis)!;
    const lane = field.lattice.lane(cell, axis);
    return lane >= low - 1 && lane <= high + 1;
  });
}

/**
 * The next place in the writing direction. A run on the grid skips holes and ends where its line of cells ends, which
 * gives null. Outside of the grid it goes on. On a cut cell it goes to the next piece ahead in the writing direction,
 * then to the next cell, or with `totals` past the cells that are not cut, as Enter does for the totals of cut cells. To
 * keep columns, as a paste does, a hole is a place of its own as long as the line goes on beyond it, and says so.
 */
export function nextPlace(
  field: Field,
  divides: Divides,
  place: Place,
  way: Way,
  { columns = false, totals = false } = {},
): { place: Place; way: Way; hole?: true } | null {
  const { lattice } = field;
  const read = readPlace(place);
  const start = cellOfPlace(field, place);
  if (!start) return null;
  if (read?.kind === "part") {
    const pieces = piecesAlong(lattice, divides, start, way);
    const next = pieces[pieces.indexOf(place) + 1];
    if (next) return { place: next, way };
  }
  const onGrid = field.cells.has(start);
  let step: { cell: Cell; way: Way } = { cell: start, way };
  for (let tries = 0; tries < stepsAlong(field); tries++) {
    const next = field.clues && step.way.axis !== lattice.reads ? acrossStacks(field, step) : stepAlong(lattice, step.cell, step.way);
    if (!next || !lattice.corners(next.cell).length) return null;
    step = next;
    const hole = onGrid && !field.cells.has(step.cell);
    if (hole) {
      if (!inReach(field, step.cell)) return null;
      if (!columns || !printedAhead(field, step)) continue;
    }
    if (totals && read?.kind === "part" && !cutsOf(lattice, divides, step.cell).length) {
      // A total goes on to the next cell that is cut, as long as the line has one.
      if (lineHasCut(field, divides, step, onGrid)) continue;
    }
    const landed = carried(field, divides, place, start, step.cell, step.way);
    if (landed !== null) return { place: landed, way: step.way, ...(hole ? { hole: true as const } : {}) };
  }
  return null;
}

/** The same slot of the next stack, or null after the last. Lines that have no stack are passed over. */
function acrossStacks({ lattice, clues }: Field, { cell, way }: { cell: Cell; way: Way }): { cell: Cell; way: Way } | null {
  const { line, at } = lattice.position(cell);
  const ahead = clues!.lines.filter((other) => (other - line) * way.dir > 0);
  const next = way.dir > 0 ? ahead[0] : ahead.at(-1);
  return next === undefined ? null : { cell: lattice.cell(next, at), way };
}

/** Whether a printed cell lies further along a way. */
function printedAhead(field: Field, from: { cell: Cell; way: Way }): boolean {
  let step = from;
  for (let tries = 0; tries < stepsAlong(field); tries++) {
    const next = stepAlong(field.lattice, step.cell, step.way);
    if (!next || !inReach(field, next.cell)) return false;
    step = next;
    if (field.cells.has(step.cell)) return true;
  }
  return false;
}

function lineHasCut(field: Field, divides: Divides, from: { cell: Cell; way: Way }, onGrid: boolean): boolean {
  let step = from;
  for (let tries = 0; tries < stepsAlong(field); tries++) {
    const next = stepAlong(field.lattice, step.cell, step.way);
    if (!next || (onGrid && !inReach(field, next.cell))) return false;
    step = next;
    if (cutsOf(field.lattice, divides, step.cell).length) return true;
  }
  return false;
}

/** The way to the next line: across the writing direction, down, or right where the lines run down. */
function across(lattice: Lattice, way: Way): Point {
  const [x, y] = headingOf(lattice, way);
  const sides: Point[] = [[-y, x], [y, -x]];
  return sides.find(([a, b]) => b > 1e-9 || (Math.abs(b) <= 1e-9 && a > 0))!;
}

/**
 * The start of the next line: the place of the same sort in the neighbouring line of cells, as near as that line
 * allows to where the run began. A slanted way's next line starts in the cell below where the run began. On the grid it
 * is the first printed cell from there in the writing direction. Along the clues of a line it is the next line that has
 * a stack.
 */
export function nextLine(field: Field, divides: Divides, start: Place, way: Way): Place | null {
  const { lattice } = field;
  const from = cellOfPlace(field, start);
  if (!from) return null;
  const below = way.then ? stepAlong(lattice, from, wayOfArrow(lattice, [0, 1]))?.cell : lineBelow(field, from, way);
  if (!below || !lattice.corners(below).length) return null;
  let cell = below;
  if (field.cells.has(from)) {
    // Holes at the start of the line are passed over. A line without a printed cell from there has no start.
    for (let tries = 0; !field.cells.has(cell) && tries < stepsAlong(field); tries++) {
      const next = stepAlong(lattice, cell, way);
      if (!next || !inReach(field, next.cell)) return null;
      cell = next.cell;
    }
    if (!field.cells.has(cell)) return null;
  }
  return carried(field, divides, start, from, cell, way) ?? cell;
}

/**
 * The cell of the neighbouring line, below or else to the right, nearest to a cell across the writing direction. Along the
 * clues of a line it is the line with the next number: rows go down, and columns and slanted strips to the right.
 */
function lineBelow(field: Field, from: Cell, way: Way): Cell | undefined {
  const { lattice } = field;
  if (way.axis === lattice.reads) {
    const other = lattice.axes.find((axis) => axis !== way.axis)!;
    return acrossStacks(field, { cell: from, way: { axis: other, dir: 1 } })?.cell;
  }
  const down = across(lattice, way);
  const lane = lattice.lane(from, way.axis);
  const centre = pointOf(lattice, from);
  const heading = headingOf(lattice, way);
  const candidates = around(lattice, from).filter((cell) => {
    const other = lattice.lane(cell, way.axis);
    return Math.abs(other - lane) === 1 && lattice.corners(cell).length && dot(subtract(pointOf(lattice, cell), centre), down) > 1e-9;
  });
  const offset = (cell: Cell) => Math.abs(dot(subtract(pointOf(lattice, cell), centre), heading));
  return candidates.sort((a, b) => offset(a) - offset(b) || (a < b ? -1 : 1))[0];
}

/** One place along an arrow, whatever the writing direction. A piece goes to the nearest piece that way. */
export function arrowPlace(field: Field, divides: Divides, place: Place, arrow: Point): Place | null {
  const { lattice } = field;
  const read = readPlace(place);
  if (read?.kind === "free") return null;
  const start = cellOfPlace(field, place);
  if (!start) return null;
  if (read?.kind === "part" || (read?.kind === "cell" && cutsOf(lattice, divides, start).length)) {
    const others = around(lattice, start).filter((cell) => lattice.corners(cell).length).sort()
      .flatMap((cell) => piecesOf(lattice, divides, cell)).filter((other) => other !== place);
    return nearestTowards(pointOf(lattice, place), arrow, others.map((other) => [other, pointOf(lattice, other)] as const));
  }
  const way = wayOfArrow(lattice, arrow);
  // A side or a corner may land only on every second triangle.
  let step: { cell: Cell; way: Way } | null = { cell: start, way };
  for (let tries = 0; tries < 2 && step; tries++) {
    step = stepAlong(lattice, step.cell, step.way);
    const landed = step && carried(field, divides, place, start, step.cell, way);
    if (landed) return landed;
  }
  return null;
}


/**
 * With Shift an arrow goes to a place of any sort around: the nearest that way, where a place that lies off that way
 * counts as further, its distance divided by the cube of how nearly it lies that way. From the middle of a cell that is
 * a spot, then the side, the spot across it and the next cell. Along a side it goes from corner to corner.
 */
export function shiftedPlace(field: Field, divides: Divides, place: Place, way: Point): Place | null {
  const { lattice } = field;
  const start = cellOfPlace(field, place);
  if (!start || readPlace(place)?.kind === "free") return null;
  const from = pointOf(lattice, place);
  const ahead = scale(way, 1 / Math.hypot(...way));
  const places = new Set(around(lattice, start).filter((cell) => field.cells.has(cell)).flatMap((cell) => [
    ...piecesOf(lattice, divides, cell),
    ...sidesOf(lattice, cell),
    ...lattice.corners(cell),
    ...lattice.corners(cell).flatMap((_, i) => [spotName(cell, 2 * i), spotName(cell, 2 * i + 1)]),
  ]));
  places.delete(place);
  let best: Place | null = null;
  let least = Infinity;
  for (const other of [...places].sort()) {
    const off = subtract(pointOf(lattice, other), from);
    const [along, away] = [dot(off, ahead), Math.hypot(...off)];
    const far = away / (along / away) ** 3;
    if (along > 1e-9 && far < least - 1e-9) [best, least] = [other, far];
  }
  return best;
}
