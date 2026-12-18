import type { Cell, Corner, Place, Point, Side } from "./names";

/**
 * What a kind of grid has to supply. A lattice is endless and knows shapes. Which of its cells are printed is kept in
 * the grid, and tools never look inside a name. Points are in cells of the grid.
 */
export interface Lattice {
  /** The directions a line of cells can run. */
  readonly axes: readonly string[];
  /** The direction that is read first, where that need not be the one that runs right, as the clues of a line. */
  readonly reads?: string;
  /** Clockwise, beginning where spoke 0 points. Empty for a cell that has no place on the sheet at the moment. */
  corners(cell: Cell): Corner[];
  /** Every cell that touches the corner. */
  cells(corner: Corner): Cell[];
  /** Where this cell shows that corner. Two cells show one corner in two places when a gap lies between them. */
  point(corner: Corner, from: Cell): Point;
  /** Null where there are no cells at all, as in a gap. `near` keeps a drag on the layer it started on. */
  cellAt(p: Point, near?: Cell): Cell | null;
  /** Like `cellAt`, but inside a gap it gives one of the cells whose edge is closest. */
  nearest(p: Point, near?: Cell): Cell | null;
  /** Lines where `nearest` stops giving this cell, other than those through its own sides. */
  limits?(cell: Cell): [Point, Point][];
  /** One name for a shared side. */
  side(a: Corner, b: Corner): Side | null;
  ends(side: Side): [Corner, Corner];
  /** The two cells that share it, or one at a closed rim. */
  beside(side: Side): Cell[];
  /** Straight on from a cell, with the direction to keep going in, which may turn at a fold. */
  step(cell: Cell, axis: string, dir: Direction): Step | null;
  /** Which line of cells it lies on. Neighbouring lines have neighbouring numbers. */
  lane(cell: Cell, axis: string): number;
  /** That direction on the sheet, one unit long. */
  heading(axis: string): Point;
  /** The same place, moved as `from` moves to `to`. Null when the shape cannot land there. */
  shift(place: Place, from: Cell, to: Cell): Place | null;
  /** The order in which the file lists cells. */
  position(cell: Cell): { line: number; at: number };
  cell(line: number, at: number): Cell;
  /** Whether this is exactly how the kind would spell one of its cells, sides or corners. */
  valid(name: Place): boolean;
}

export type Direction = 1 | -1;
export interface Step { cell: Cell; axis: string; dir: Direction }
