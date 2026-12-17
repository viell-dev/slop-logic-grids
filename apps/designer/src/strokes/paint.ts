import type { Draft } from "../document/document";
import type { Lattice } from "../geometry/lattice";
import type { Cell, Place, Point } from "../geometry/names";
import { depths, outlineOf, widthOf } from "../geometry/shape";
import { cellsCrossed } from "./crossings";
import { Steps } from "./steps";
import type { Stroke } from "./stroke";

/** How far into a cell the path has to get, as a part of the cell's width. */
const INSIDE = 0.1;

/** Visits the cells that the pointer passes, one step for each. */
export class PaintStroke implements Stroke {
  private readonly steps: Steps;
  private readonly start: Cell | null;
  private readonly startDepth: number;
  private at: Point;

  constructor(
    draft: Draft,
    private readonly lattice: Lattice,
    press: Point,
    private readonly paint: (place: Place) => void,
  ) {
    this.steps = new Steps(draft);
    this.at = press;
    this.start = lattice.cellAt(press);
    // The pressed cell counts even when it was pressed near its side, then and when the path comes back to that point.
    const depth = this.start ? Math.min(...depths(outlineOf(lattice, this.start), press)) / widthOf(lattice, this.start) : INSIDE;
    this.startDepth = Math.min(INSIDE, depth - 0.02);
    if (this.start) this.steps.arrive(this.start, () => this.paint(this.start!));
  }

  get count(): number { return this.steps.count; }

  move(to: Point): void {
    const depth = (cell: Cell) => (cell === this.start ? this.startDepth : INSIDE);
    for (const cell of cellsCrossed(this.lattice, this.at, to, depth, this.start ?? undefined)) {
      this.steps.arrive(cell, () => this.paint(cell));
    }
    this.at = to;
  }
}
