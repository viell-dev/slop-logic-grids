import { TEMPLATE_SIDE } from "../model/shapes";

/** A position on the template grid, in cell widths from its top-left corner. */
export interface TemplatePoint {
  readonly x: number;
  readonly y: number;
}

/** The longest gap between the points checked along a fast pointer movement, in cell widths. */
const SAMPLE_SPACING = 0.2;

/** The template cell under a point, or `null` outside the grid. */
export function templateCellAt({ x, y }: TemplatePoint): number | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const column = Math.floor(x);
  const row = Math.floor(y);
  if (column < 0 || row < 0 || column >= TEMPLATE_SIDE || row >= TEMPLATE_SIDE) return null;
  return row * TEMPLATE_SIDE + column;
}

/**
 * The template cells a pointer passes on its way between two points, in order and each once, so a
 * fast drag still marks every cell it crosses. The starting cell is left out: the gesture already
 * covered it. Parts of the path outside the grid mark nothing.
 */
export function cellsAlong(from: TemplatePoint, to: TemplatePoint): number[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / SAMPLE_SPACING));
  const start = templateCellAt(from);
  const cells: number[] = [];
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    const cell = templateCellAt({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    if (cell !== null && cell !== start && !cells.includes(cell)) cells.push(cell);
  }
  return cells;
}

/** Fills or clears cells of a template drawing. Returns the same set when nothing changes. */
export function withTemplateCells(draft: ReadonlySet<number>, cells: readonly number[], filled: boolean): ReadonlySet<number> {
  const changed = cells.filter((cell) => draft.has(cell) !== filled);
  if (changed.length === 0) return draft;
  const next = new Set(draft);
  for (const cell of changed) {
    if (filled) next.add(cell);
    else next.delete(cell);
  }
  return next;
}
