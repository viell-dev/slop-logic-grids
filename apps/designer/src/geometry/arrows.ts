import type { Lattice } from "./lattice";
import type { Cell, Point } from "./names";
import { around, centreOf, dot, subtract } from "./shape";

export type Arrow = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
const WAYS: Record<Arrow, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
export const isArrow = (key: string): key is Arrow => Object.hasOwn(WAYS, key);

/**
 * Where an arrow key leads from a cell: along a line of cells where one runs that way, otherwise to the touching cell
 * that lies most nearly that way. `before` is the cell that was just left, and wins on a tie, so that up and down again
 * comes back to it.
 */
export function arrowFrom(lattice: Lattice, cell: Cell, arrow: Arrow, before?: Cell | null): Cell | null {
  const way = WAYS[arrow];
  for (const axis of lattice.axes) {
    const along = dot(lattice.heading(axis), way);
    if (Math.abs(along) > 1 - 1e-9) return lattice.step(cell, axis, along > 0 ? 1 : -1)?.cell ?? null;
  }
  const centre = centreOf(lattice, cell);
  let best: { cell: Cell; nearly: number } | null = null;
  for (const other of around(lattice, cell)) {
    if (other === cell) continue;
    const [x, y] = subtract(centreOf(lattice, other), centre);
    const nearly = dot([x, y], way) / Math.hypot(x, y);
    const tie = best !== null && Math.abs(nearly - best.nearly) < 1e-9;
    if (!best || (tie ? other === before || (best.cell !== before && other < best.cell) : nearly > best.nearly)) {
      best = { cell: other, nearly };
    }
  }
  return best && best.nearly > 0 ? best.cell : null;
}
