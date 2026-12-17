/** Says in words where the pointer is and what is there. */
import type { FillMark, Paint } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { fillAt } from "../document/fills";
import { STANDARD } from "../document/inks";
import type { Field } from "../geometry/fields";
import { KINDS } from "../geometry/kinds";
import type { Cell } from "../geometry/names";

const lowest = new WeakMap<Field, Record<string, number>>();

/** Lines are counted from the first one that has a printed cell. */
function firstLanes(field: Field): Record<string, number> {
  const known = lowest.get(field);
  if (known) return known;
  const lanes = Object.fromEntries(field.lattice.axes.map((axis) =>
    [axis, [...field.cells].reduce((least, cell) => Math.min(least, field.lattice.lane(cell, axis)), Infinity)]));
  lowest.set(field, lanes);
  return lanes;
}

/** `row 3 · column 6`, or `row 2 · / strip 4 · \ strip 1` where lines run in three directions. */
export function cellWords(field: Field, cell: Cell): string {
  const names: Record<string, string> = KINDS[field.grid.kind].lines;
  const first = firstLanes(field);
  const count = (axis: string) => field.lattice.lane(cell, axis) - (first[axis] ?? 0) + 1;
  if (field.block) {
    const [along, across] = field.lattice.axes as [string, string];
    return `${names[along]} ${count(along)} · clue ${count(across)} from the grid`;
  }
  if (!field.cells.has(cell)) return "beside the grid";
  return field.lattice.axes.map((axis) => `${names[axis]} ${count(axis)}`).join(" · ");
}

export function paintWords(paint: Paint): string {
  if (typeof paint === "object") return "split" in paint ? `${paintWords(paint.split[0])} and ${paintWords(paint.split[1])}` : `${paintWords(paint.ink)} pattern`;
  return STANDARD.find((entry) => entry.ink === paint)?.name.toLowerCase() ?? paint;
}

export function contentWords(document: DesignDocument, drawing: Drawing, field: Field, cell: Cell): string {
  const marks = document.marks(drawing);
  const fill: FillMark | undefined = fillAt((key) => marks.get(key), field.lattice, cell);
  return fill ? paintWords(fill.look.paint) : "empty";
}
