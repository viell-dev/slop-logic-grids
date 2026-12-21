import type { DesignDocument } from "../document/document";
import { placeOf } from "../document/design";
import { toSheet, type Field } from "../geometry/fields";
import { boundsOf, outlinesOf } from "../geometry/outline";
import { add, centreOf, outlineOf, scale, subtract, widthOf } from "../geometry/shape";
import type { Game } from "../play/game";
import type { Band } from "../play/guides";
import { markOutline } from "./markShapes";
import { group, path, type Shape } from "./shapes";
import { closedPath, openPath, pixels } from "./units";

function rim({ field, cells }: Band): string {
  return outlinesOf(field.lattice, cells).map((loop) => closedPath(loop.map(({ point }) => toSheet(field, point)))).join("");
}

function edged(d: string, ink: string, width: number): Shape[] {
  return ["white", ink].map((stroke, i) => path(d, {
    stroke, fill: "none", "stroke-width": width + (i ? 0 : 2), "stroke-linecap": "round", "stroke-linejoin": "round",
  }));
}

export function guideShapes(game: Game): Shape[] {
  const { active, guides, selected, cursor, sheet } = game;
  const shapes: Shape[] = [];
  if (active === "Write" && guides.helpers.selection) {
    const bands = guides.through(!selected.length && cursor ? [cursor] : selected);
    if (bands.length) shapes.push(group(bands.map((band) => path(rim(band), { fill: "#f6ac21", "fill-rule": "evenodd" })),
      { opacity: 0.23, "data-guide": "selection" }));
  }
  if (guides.helpers.pointer && guides.hover) {
    const d = guides.through([guides.hover]).map(rim).join("");
    if (d) shapes.push(group(edged(d, "#1662ce", 1.65), { "data-guide": "pointer" }));
  }
  // Inset the matching rims so adjacent matches stay distinct, even under the two line guides.
  let matches = "";
  for (const cell of game.matchingCells()) {
    const field = sheet.fields.of(cell)!;
    const centre = centreOf(field.lattice, cell);
    matches += closedPath(outlineOf(field.lattice, cell).map((p) =>
      toSheet(field, add(centre, scale(subtract(p, centre), 0.84)))));
  }
  if (matches) shapes.push(group(edged(matches, "#a32183", 2.5), { "data-guide": "matching" }));
  return shapes;
}

/** One tick per stack, set solely by the solver. A tile behind a number belongs to the same clue. */
function ticks(sheet: DesignDocument): Shape[] {
  const shapes: Shape[] = [];
  for (const field of sheet.fields.list) {
    if (!field.block || !field.clues) continue;
    const { gap, slot } = field.block;
    const { lattice, clues } = field;
    const done = new Map<number, boolean>();
    for (const cell of field.cells) {
      const line = lattice.lane(cell, field.block.axis);
      const keys = [...sheet.at("start", "text", cell), ...sheet.at("start", "symbol", cell)];
      if (!keys.length) keys.push(...sheet.at("start", "fill", cell));
      if (keys.length && done.get(line) !== false) done.set(line, keys.every((key) => sheet.crossed.has(key)));
    }
    for (const [line, complete] of done) {
      if (!complete) continue;
      const cell = lattice.cell(line, 0);
      const centre = centreOf(lattice, cell);
      const room = gap >= 0.32;
      // In a narrow gap keep clear of the number and the slash through it, including two-digit clues.
      const width = widthOf(lattice, cell);
      const offset = room ? scale(clues.outward, -(slot + gap) / 2) : scale([1, 1], width * 0.305);
      const [x, y] = toSheet(field, add(centre, offset));
      const r = field.unit * (room ? Math.min(0.19, gap * 0.38) : width * 0.115);
      shapes.push(group(edged(openPath([[x - r, y], [x - r / 4, y + r * 0.75], [x + r, y - r]]), "#087945", 3),
        { "data-finished": line }));
    }
  }
  return shapes;
}

function writing(field: Field, cell: string, values: string[], corner: boolean): Shape {
  const [x, y] = toSheet(field, centreOf(field.lattice, cell));
  const unit = widthOf(field.lattice, cell) * field.unit;
  const rows = corner && values.length > 5 ? [values.slice(0, Math.ceil(values.length / 2)), values.slice(Math.ceil(values.length / 2))] : [values];
  const text = rows.map((row, i): Shape => {
    const size = unit * Math.min(corner ? 0.24 : 0.32, 1.1 / row.length);
    return { tag: "text", text: row.join(""), attributes: {
      x: pixels(x - (corner ? 0.34 * unit : 0)), y: pixels(y + (corner ? (i ? 0.3 : -0.3) * unit : 0) + size * 0.35),
      "text-anchor": corner ? "start" : "middle", "font-size": pixels(size), "font-weight": 600,
      fill: "#243f64", stroke: "white", "stroke-width": pixels(size * 0.18), "paint-order": "stroke",
    } };
  });
  return group(text, { "data-note": corner ? "corner" : "centre" });
}

export function noteShapes(game: Game): Shape[] {
  if (game.hidden) return [];
  const { sheet } = game;
  const shapes: Shape[] = [];
  for (const [cell, notes] of sheet.notes) {
    const field = sheet.fields.of(cell)!;
    if (notes.colour) shapes.push(path(closedPath(outlineOf(field.lattice, cell).map((p) => toSheet(field, p))),
      { fill: notes.colour, "fill-opacity": 0.44, "data-note": "colour" }));
    if (game.text(cell)) continue;
    if (notes.corner) shapes.push(writing(field, cell, notes.corner, true));
    if (notes.centre) shapes.push(writing(field, cell, notes.centre, false));
  }
  if (sheet.crossed.size) {
    for (const key of sheet.crossed.keys()) {
      const mark = sheet.get("start", key)!;
      const cell = placeOf(key);
      const field = sheet.fields.of(cell);
      const tile = field && field.cells.has(cell) && "text" in mark && mark.look.backing === "place";
      const box = boundsOf(tile ? outlineOf(field.lattice, cell).map((p) => toSheet(field, p)) : markOutline(sheet.fields, key, mark));
      if (!box) continue;
      const { left, top, right, bottom } = box;
      const inset = tile ? (right - left) * 0.18 : 0;
      shapes.push(group(edged(openPath([[left + inset, bottom - inset], [right - inset, top + inset]]), "#425374", 2.5), { "data-note": "crossed" }));
    }
    shapes.push(...ticks(sheet));
  }
  return shapes;
}
