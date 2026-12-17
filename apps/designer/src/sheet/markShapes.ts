import { kindOf, placeOf, type FillMark, type Key, type Mark } from "../document/design";
import type { Drawing } from "../document/document";
import { slicesAt } from "../document/fills";
import { toSheet, type Fields } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { mean, outlineOf } from "../geometry/shape";
import { paintShapes } from "./paintShapes";
import type { Shape } from "./shapes";

/** One mark, drawn: where it belongs on the sheet and what it looks like. */
export interface MarkShapes { shapes: Shape[]; at: Point }

/** What lies above what, from the bottom up. */
export const LAYERS = ["paper", "start fill", "end fill", "printed"] as const;
export type Layer = (typeof LAYERS)[number];

/** The layer of a mark, or null for a kind that this version of the sheet does not draw yet. */
export function layerOf(drawing: Drawing, key: Key): Layer | null {
  return kindOf(key) === "fill" ? `${drawing} fill` : null;
}

/** The corners of what a mark covers, on the sheet. Empty when its place is not there at the moment. */
export function markOutline(fields: Fields, key: Key): Point[] {
  const place = placeOf(key);
  const field = fields.of(place);
  if (!field || kindOf(key) !== "fill") return [];
  return outlineOf(field.lattice, slicesAt(field.lattice, place).cell).map((p) => toSheet(field, p));
}

/** What a mark looks like, or null when its place is not on the sheet at the moment. */
export function markShapes(fields: Fields, key: Key, mark: Mark): MarkShapes | null {
  const place = placeOf(key);
  const field = fields.of(place);
  if (!field || kindOf(key) !== "fill") return null;
  const outline = markOutline(fields, key);
  if (!outline.length) return null;
  const { slices } = slicesAt(field.lattice, place);
  const { look, from } = mark as FillMark;
  return { shapes: paintShapes(look.paint, outline, slices, from, field.unit), at: mean(outline) };
}
