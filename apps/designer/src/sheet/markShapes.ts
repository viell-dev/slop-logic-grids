import { kindOf, placeOf, type BorderMark, type FillMark, type Key, type Mark } from "../document/design";
import type { Drawing } from "../document/document";
import { slicesAt } from "../document/fills";
import { toSheet, type Fields } from "../geometry/fields";
import { readPlace, spokeName, type Cell, type Point } from "../geometry/names";
import { mean, outlineOf, sidesOf, slicesOf } from "../geometry/shape";
import { borderLines, borderShapes } from "./borderShapes";
import { paintShapes } from "./paintShapes";
import { inkAlong, type Scene } from "./scene";
import type { Shape } from "./shapes";

/** One mark, drawn: where it belongs on the sheet and what it looks like. */
export interface MarkShapes { shapes: Shape[]; at: Point }

/** What lies above what, from the bottom up. */
export const LAYERS = ["paper", "start fill", "end fill", "printed", "start border", "end border"] as const;
export type Layer = (typeof LAYERS)[number];

/** The layer of a mark, or null for a kind that this version of the sheet does not draw yet. */
export function layerOf(drawing: Drawing, key: Key): Layer | null {
  const kind = kindOf(key);
  return kind === "fill" || kind === "border" ? `${drawing} ${kind}` : null;
}

/** The corners of what a mark covers, on the sheet. Empty when its place is not there at the moment. */
export function markOutline(fields: Fields, key: Key): Point[] {
  const place = placeOf(key);
  const field = fields.of(place);
  if (!field) return [];
  if (kindOf(key) === "border") return borderLines(field, place).flat();
  if (kindOf(key) !== "fill") return [];
  return outlineOf(field.lattice, slicesAt(field.lattice, place).cell).map((p) => toSheet(field, p));
}

/** What a mark looks like, or null when its place is not on the sheet at the moment. */
export function markShapes(scene: Scene, key: Key, mark: Mark): MarkShapes | null {
  const place = placeOf(key);
  const field = scene.fields.of(place);
  const outline = field ? markOutline(scene.fields, key) : [];
  if (!field || !outline.length) return null;
  const at = mean(outline);
  if (kindOf(key) === "border") {
    const { look } = mark as BorderMark;
    return { shapes: borderShapes(field, place, look, inkAlong(scene, field, place, look.ink)), at };
  }
  const { slices } = slicesAt(field.lattice, place);
  const { look, from } = mark as FillMark;
  return { shapes: paintShapes(look.paint, outline, slices, from, field.unit), at };
}

/** The marks that take their colour from a cell: those on its sides and spokes. */
export function marksOnCell(fields: Fields, cell: Cell): Key[] {
  const field = fields.of(cell);
  if (!field) return [];
  const { lattice } = field;
  const spokes = Array.from({ length: slicesOf(lattice, cell) }, (_, spoke) => spokeName(cell, spoke));
  return [...sidesOf(lattice, cell), ...spokes].map((place) => `border|${place}`);
}

/** The cell that a fill belongs to. */
export function cellOfFill(key: Key): Cell | null {
  const read = kindOf(key) === "fill" ? readPlace(placeOf(key)) : null;
  return read?.kind === "cell" || read?.kind === "part" ? read.cell : null;
}
