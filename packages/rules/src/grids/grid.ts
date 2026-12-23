import type { Kind } from "./kind.ts";
import { square } from "./square.ts";
import { triangle } from "./triangle.ts";

/** Every kind of grid. Adding one takes its own file and one entry here. */
export const KINDS: Readonly<Record<string, Kind>> = { square, triangle };

export type Spot = "cell" | "side" | "corner";
export const SPOTS: readonly Spot[] = ["cell", "side", "corner"];

export interface Line { readonly family: string; readonly name: string; readonly cells: readonly number[] }
export interface Direction { readonly name: string; readonly next: readonly number[] }

/**
 * The cells, sides and corners that a puzzle has, by number, and what touches what. Everything here follows from the
 * kind of the grid and its list of cells, so nothing outside of `grids/` can tell squares from triangles.
 */
export interface Grid {
  readonly kind: string;
  readonly straight: boolean;
  readonly names: Readonly<Record<Spot, readonly string[]>>;
  /** The number of a place, or undefined when the grid has no such place. */
  find(spot: Spot, name: string): number | undefined;
  /** `at.cell.side[3]` are the sides of cell 3. `at.cell.cell` goes across a side, `at.corner.corner` along one. */
  readonly at: Readonly<Record<Spot, Readonly<Record<Spot, readonly (readonly number[])[]>>>>;
  /** The cells that share at least a corner with a cell. */
  readonly near: readonly (readonly number[])[];
  /** A side with a cell on both sides, a corner with every cell that the kind has there. Every cell is inner. */
  readonly inner: Readonly<Record<Spot, readonly boolean[]>>;
  readonly lines: readonly Line[];
  readonly families: readonly string[];
  readonly directions: readonly Direction[];
}

export type Stretch = readonly [line: number, first: number, last: number];

export function makeGrid(kind: Kind, stretches: readonly Stretch[], cut: ReadonlySet<string> = new Set()): Grid {
  const cells = stretches
    .flatMap(([line, first, last]) => Array.from({ length: last - first + 1 }, (_, k) => kind.cell(line, first + k)))
    .filter((cell) => !cut.has(cell));
  const names = {
    cell: cells,
    side: [...new Set(cells.flatMap((cell) => kind.sides(cell)))],
    corner: [...new Set(cells.flatMap((cell) => kind.corners(cell)))],
  };
  const numbers = {
    cell: new Map(names.cell.map((name, i) => [name, i])),
    side: new Map(names.side.map((name, i) => [name, i])),
    corner: new Map(names.corner.map((name, i) => [name, i])),
  };
  const known = (spot: Spot, list: readonly string[]) => list.flatMap((name) => numbers[spot].get(name) ?? []);

  const cellSide = names.cell.map((cell) => known("side", kind.sides(cell)));
  const cellCorner = names.cell.map((cell) => known("corner", kind.corners(cell)));
  const sideCell = names.side.map((side) => known("cell", kind.beside(side)));
  const sideCorner = names.side.map((side) => known("corner", kind.ends(side)));
  const cornerCell = names.corner.map((corner) => known("cell", kind.around(corner)));
  const cornerSide = names.corner.map((): number[] => []);
  sideCorner.forEach((ends, side) => ends.forEach((corner) => cornerSide[corner]!.push(side)));
  const others = (list: readonly number[], self: number) => [...new Set(list)].filter((one) => one !== self);
  const at = {
    cell: {
      cell: cellSide.map((sides, i) => others(sides.flatMap((side) => sideCell[side]!), i)),
      side: cellSide, corner: cellCorner,
    },
    side: {
      cell: sideCell,
      side: sideCorner.map((ends, i) => others(ends.flatMap((corner) => cornerSide[corner]!), i)),
      corner: sideCorner,
    },
    corner: {
      cell: cornerCell, side: cornerSide,
      corner: cornerSide.map((sides, i) => others(sides.flatMap((side) => sideCorner[side]!), i)),
    },
  };

  const lines: Line[] = [];
  const directions: Direction[] = [];
  for (const { family, ahead, back, lane, along } of kind.axes) {
    const lanes = new Map<number, number[]>();
    names.cell.forEach((cell, i) => {
      const key = lane(cell);
      if (!lanes.has(key)) lanes.set(key, []);
      lanes.get(key)!.push(i);
    });
    const next = { ahead: names.cell.map(() => -1), back: names.cell.map(() => -1) };
    [...lanes].sort(([a], [b]) => a - b).forEach(([, own], k) => {
      const place = (cell: number) => along(names.cell[cell]!);
      own.sort((a, b) => place(a) - place(b));
      lines.push({ family, name: `${family} ${k + 1}`, cells: own });
      // A line goes on behind a hole. A step from cell to cell does not.
      own.forEach((cell, i) => {
        const after = own[i + 1];
        if (after === undefined || place(after) !== place(cell) + 1) return;
        next.ahead[cell] = after;
        next.back[after] = cell;
      });
    });
    directions.push({ name: ahead, next: next.ahead }, { name: back, next: next.back });
  }

  return {
    kind: kind.name, straight: kind.straight, names, at, lines, directions,
    find: (spot, name) => numbers[spot].get(name),
    near: cellCorner.map((corners, i) => others(corners.flatMap((corner) => cornerCell[corner]!), i)),
    inner: {
      cell: names.cell.map(() => true),
      side: names.side.map((side, i) => sideCell[i]!.length === kind.beside(side).length),
      corner: names.corner.map((corner, i) => cornerCell[i]!.length === kind.around(corner).length),
    },
    families: kind.axes.map((axis) => axis.family),
  };
}
