import { toSheet } from "../geometry/fields";
import { outlinesOf } from "../geometry/outline";
import type { Game } from "../play/game";
import { cursorShapes, HIGHLIGHT } from "./overlay";
import { path, type Shape } from "./shapes";
import { closedPath } from "./units";

/** One rim around the selection. A dotted cursor can travel over givens without selecting them. */
export function answerSelection({ selected, sheet, cursor }: Game): Shape[] {
  const shapes: Shape[] = [];
  for (const field of sheet.fields.list) {
    const cells = selected.filter((cell) => field.cells.has(cell));
    if (cells.length) {
      const d = outlinesOf(field.lattice, cells).map((loop) => closedPath(loop.map(({ point }) => toSheet(field, point)))).join("");
      shapes.push(path(d, { fill: "#ffbc51", "fill-opacity": 0.18, stroke: HIGHLIGHT, "stroke-width": 3, "stroke-linejoin": "round" }));
    }
    if (cursor && field.cells.has(cursor) && (selected.length !== 1 || selected[0] !== cursor)) {
      shapes.push(...cursorShapes(field, cursor, null, false));
    }
  }
  return shapes;
}
