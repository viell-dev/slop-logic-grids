/**
 * Where the path of the pointer goes. A position is a name, and it depends on the point alone: not on the way there, not
 * on how fast the hand was and not on how the movement was split into pointer events. A path that goes back therefore
 * passes the same positions in reverse.
 */
import type { Lattice } from "../geometry/lattice";
import type { Cell, Point } from "../geometry/names";
import { around, centreOf, cross, depths, distance, dot, outlineOf, subtract, widthOf } from "../geometry/shape";

/** Parts of a path that are shorter than this only touch, and two distances closer than this are equal. */
export const TOUCH = 1e-9;

/** Where a straight piece of path crosses a boundary, as parts of its length. */
export type Boundary = (from: Point, to: Point) => number[];

/** A division of the sheet into positions, told cell by cell. */
export interface Positions {
  /** Everything in and around this cell at which the position can change. */
  boundaries(cell: Cell): readonly Boundary[];
  /** The position of a point to which this cell is the nearest, or null for none. */
  at(cell: Cell, p: Point): string | null;
}

/** The boundary where a linear function of the point is zero. Its values at both ends tell where that is. */
export const zeroOf = (value: (p: Point) => number): Boundary => (from, to) => {
  const [a, b] = [value(from), value(to)];
  return a < 0 === b < 0 ? [] : [a / (a - b)];
};

/** The boundary of a circle. A straight piece of path can cross it twice. */
export const circleOf = (centre: Point, radius: number): Boundary => (from, to) => {
  const way = subtract(to, from);
  const off = subtract(from, centre);
  const [a, b, c] = [dot(way, way), 2 * dot(off, way), dot(off, off) - radius * radius];
  const room = b * b - 4 * a * c;
  if (a === 0 || room < 0) return [];
  const root = Math.sqrt(room);
  return [(-b - root) / (2 * a), (-b + root) / (2 * a)];
};

/** The boundary along a line through two points. */
export const sideOfLine = (a: Point, b: Point): Boundary => zeroOf((p) => cross(subtract(b, a), subtract(p, a)));

/** What the strokes need to know of a cell, worked out once for each. */
export interface Cellular { outline: readonly Point[]; centre: Point; width: number }

export function remember<Value>(make: (cell: Cell) => Value): (cell: Cell) => Value {
  const known = new Map<Cell, Value>();
  return (cell) => {
    let value = known.get(cell);
    if (value === undefined) known.set(cell, (value = make(cell)));
    return value;
  };
}

export const cellular = (lattice: Lattice): ((cell: Cell) => Cellular) =>
  remember((cell) => ({ outline: outlineOf(lattice, cell), centre: centreOf(lattice, cell), width: widthOf(lattice, cell) }));

/** How far along a line from one point to another a point is, 0 at the first and 1 at the second. */
export function along(a: Point, b: Point, p: Point): number {
  const way = subtract(b, a);
  return dot(subtract(p, a), way) / dot(way, way);
}

/** How far apart the path is looked at to find the cells beside it. */
const STEP = 0.25;
const BESIDE: readonly Point[] = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y): Point => [x * STEP, y * STEP]));

/** Every cell that the path can come near. Some of them it does not enter. */
function cellsNear(lattice: Lattice, from: Point, to: Point, near: Cell | undefined, widthAt: (cell: Cell) => number): Set<Cell> {
  const cells = new Set<Cell>();
  const seen = new Set<Cell>();
  let step = STEP;
  const look = (p: Point) => {
    const cell = lattice.nearest(p, near);
    if (!cell || seen.has(cell)) return;
    seen.add(cell);
    for (const other of around(lattice, cell)) cells.add(other);
    step = Math.min(step, widthAt(cell) / 4);
  };
  for (let gone = 0, length = distance(from, to); ; gone += step) {
    const t = length > gone ? gone / length : 1;
    const [x, y] = between(from, to, t);
    // Between a grid and its clues lies a band that can be thinner than a step. The slot behind it is not.
    for (const [dx, dy] of BESIDE) look([x + dx, y + dy]);
    if (t === 1) return cells;
  }
}

const between = (from: Point, to: Point, t: number): Point => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];

/** The part of a straight piece of path that lies inside a convex outline. */
function inside(outline: readonly Point[], from: Point, to: Point): [start: number, end: number] | null {
  let [start, end] = [0, 1];
  const [first, last] = [depths(outline, from), depths(outline, to)];
  for (let i = 0; i < outline.length; i++) {
    const [a, b] = [first[i]!, last[i]!];
    if (a < 0 && b < 0) return null;
    if (a < 0) start = Math.max(start, a / (a - b));
    else if (b < 0) end = Math.min(end, a / (a - b));
  }
  return end > start ? [start, end] : null;
}

/** Walks along paths and names the positions they pass. */
export class Walk {
  private readonly cell: (cell: Cell) => Cellular;
  /** The lines through the sides of a cell and what else limits it. */
  private readonly sides: (cell: Cell) => Boundary[];

  constructor(
    private readonly lattice: Lattice,
    private readonly positions: Positions,
    /** Keeps the walk on the layer where it started. */
    private readonly near?: Cell,
  ) {
    this.cell = cellular(lattice);
    this.sides = remember((cell) => {
      const { outline } = this.cell(cell);
      const limits = lattice.limits?.(cell) ?? [];
      return [...outline.map((a, i) => sideOfLine(a, outline[(i + 1) % outline.length]!)), ...limits.map(([a, b]) => sideOfLine(a, b))];
    });
  }

  /** The position of a point. */
  at(p: Point): string | null {
    const cell = this.lattice.nearest(p, this.near);
    return cell && this.positions.at(cell, p);
  }

  /** The positions on the way from one point to another, in order and without repeats. Null stretches are left out. */
  passed(from: Point, to: Point): string[] {
    const length = distance(from, to);
    if (length < TOUCH) return [];
    const cuts = new Set([0, 1]);
    const covered: [number, number][] = [];
    const cells = [...cellsNear(this.lattice, from, to, this.near, (cell) => this.cell(cell).width)].filter((cell) => this.cell(cell).outline.length);
    const cut = (cell: Cell, start: number, end: number) => {
      for (const boundary of this.positions.boundaries(cell)) for (const t of boundary(from, to)) if (t > start && t < end) cuts.add(t);
    };
    for (const cell of cells) {
      const part = inside(this.cell(cell).outline, from, to);
      if (!part) continue;
      covered.push(part);
      cuts.add(part[0]).add(part[1]);
      cut(cell, ...part);
    }
    // What no cell covers lies in a gap or beside a clue block. Any cell near it may have a boundary there, and which
    // cell is nearest changes on the lines that limit them.
    let reached = 0;
    for (const [start, end] of [...covered.sort((a, b) => a[0] - b[0]), [1, 1] as const]) {
      if ((start - reached) * length > TOUCH) {
        for (const cell of cells) {
          cut(cell, reached, start);
          for (const side of this.sides(cell)) for (const t of side(from, to)) if (t > reached && t < start) cuts.add(t);
        }
      }
      reached = Math.max(reached, end);
    }

    const passed: string[] = [];
    const sorted = [...cuts].sort((a, b) => a - b);
    // Between two cuts nothing changes, so the middle decides, where no tie and no rounding can.
    for (let i = 1; i < sorted.length; i++) {
      const [start, end] = [sorted[i - 1]!, sorted[i]!];
      if ((end - start) * length <= TOUCH) continue;
      const position = this.at(between(from, to, (start + end) / 2));
      if (position !== null && position !== passed.at(-1)) passed.push(position);
    }
    return passed;
  }
}
