import { toSheet } from "../geometry/fields";
import { outlinesOf } from "../geometry/outline";
import { middle, pointOf } from "../geometry/shape";
import type { Game } from "../play/game";
import { cursorShapes, HIGHLIGHT } from "./overlay";
import { path, type Shape } from "./shapes";
import { closedPath, openPath } from "./units";

/** One rim around the selection. A dotted cursor can travel over givens without selecting them. */
export function answerSelection({ selected, sheet, cursor, active }: Game): Shape[] {
  const shapes: Shape[] = [];
  let crosses = "";
  for (const key of sheet.crosses.keys()) {
    const [place, other] = key.slice(key.indexOf("|") + 1).split(" ") as [string, string?];
    const field = sheet.fields.of(place)!;
    const at = pointOf(field.lattice, place);
    const [x, y] = toSheet(field, other ? middle(at, pointOf(field.lattice, other)) : at);
    const r = field.unit * 0.13;
    crosses += openPath([[x - r, y - r], [x + r, y + r]]) + openPath([[x - r, y + r], [x + r, y - r]]);
  }
  if (crosses) {
    shapes.push(path(crosses, { stroke: "#fff", "stroke-width": 5, "stroke-linecap": "round" }));
    shapes.push(path(crosses, { stroke: "#435d80", "stroke-width": 2.5, "stroke-linecap": "round" }));
  }
  if (active !== "Write") return shapes;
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
