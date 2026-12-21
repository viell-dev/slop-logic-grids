import { borderAt } from "../document/cuts";
import type { DesignDocument } from "../document/document";
import { toSheet } from "../geometry/fields";
import { outlinesOf } from "../geometry/outline";
import { middle, outlineOf, pointOf } from "../geometry/shape";
import type { Game } from "../play/game";
import { divisionList, type Division } from "../play/division";
import { WALL } from "../play/divide";
import { borderShapes } from "./borderShapes";
import { cursorShapes, HIGHLIGHT } from "./overlay";
import { extentOf, pictureOf } from "./picture";
import { path, type Shape } from "./shapes";
import { guideShapes, noteShapes } from "./playingNotes";
import { closedPath, openPath, UNIT } from "./units";

/** The author sees both neighbours of each open edge against the actual End. */
export function openAreas(document: DesignDocument, { open, gaps }: Division) {
  const { left, top, right, bottom } = extentOf(document, ["start", "end"]);
  const box = [left - 0.1, top - 0.1, right - left + 0.2, bottom - top + 0.2].map((x) => x * UNIT).join(" ");
  const shapes = pictureOf(document, ["start", "end"]);
  for (const cell of open) {
    const field = document.fields.of(cell)!;
    const d = closedPath(outlineOf(field.lattice, cell).map((point) => toSheet(field, point)));
    shapes.push(path(d, { fill: "#de493f44" }));
  }
  for (const side of gaps) {
    shapes.push(...borderShapes(document.fields.of(side)!, side, { ...WALL, dash: "dashed" }, "#bb3026"));
  }
  return { box, shapes };
}

/** One rim around the selection. A dotted cursor can travel over givens without selecting them. */
export function answerSelection(game: Game, pictureOnly = false): Shape[] {
  const { selected, sheet, cursor, active, result, proposal: { division } } = game;
  const shapes = pictureOnly ? [] : [...noteShapes(game), ...guideShapes(game)];
  if (division) {
    const list = divisionList(sheet.fields, division, sheet.marks("end"), sheet.walls);
    for (const part of list) {
      if (division.given.has(part)) continue;
      if (pictureOnly && sheet.fields.of(part)?.block) continue;
      const full = result === "match" || borderAt(sheet, "walls", part);
      const look = full ? WALL : { ...WALL, width: 0.035 };
      shapes.push(...borderShapes(sheet.fields.of(part)!, part, look, look.ink));
    }
  }
  if (pictureOnly) return shapes;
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
