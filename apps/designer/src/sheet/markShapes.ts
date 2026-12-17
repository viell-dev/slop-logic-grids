import { kindOf, placeOf, type BorderMark, type FillMark, type Key, type Mark, type TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { slicesAt } from "../document/fills";
import { inksOfPaint, SHEET } from "../document/inks";
import { toSheet, type Field, type Fields } from "../geometry/fields";
import { halfName, readPlace, spokeName, type Cell, type Place, type Point } from "../geometry/names";
import { mean, outlineOf, sidesOf, slicesOf } from "../geometry/shape";
import { borderLines, borderShapes } from "./borderShapes";
import { inkOn } from "./contrast";
import { paperOf } from "./gridShapes";
import { paintShapes } from "./paintShapes";
import { inkUnder, sceneOf, type Scene } from "./scene";
import type { Shape } from "./shapes";
import { boxOf, layFree, layText, textShapes, type Laid } from "./textShapes";

/** One mark, drawn: where it belongs on the sheet and what it looks like. */
export interface MarkShapes { shapes: Shape[]; at: Point }

/** What lies above what, from the bottom up. */
export const LAYERS = ["paper", "start fill", "end fill", "printed", "start border", "end border", "start text", "end text"] as const;
export type Layer = (typeof LAYERS)[number];

const DRAWN = new Set(["fill", "border", "text"]);

/** The layer of a mark, or null for a kind that this version of the sheet does not draw yet. */
export function layerOf(drawing: Drawing, key: Key): Layer | null {
  const kind = kindOf(key);
  return DRAWN.has(kind) ? (`${drawing} ${kind}` as Layer) : null;
}

/** Where a mark stands: the place of its key, or for a free one the point it holds. */
export const placeOfMark = (key: Key, mark?: Mark): Place => (mark && "at" in mark && mark.at) || placeOf(key);

/** The corners of what a mark covers, on the sheet. Empty when its place is not there at the moment. */
export function markOutline(fields: Fields, key: Key, mark?: Mark): Point[] {
  const place = placeOfMark(key, mark);
  const kind = kindOf(key);
  const read = readPlace(place);
  if (kind === "text" && read?.kind === "free" && mark) return boxOf(layFree(mark as TextMark, read.at));
  const field = fields.of(place);
  if (!field || !onSheet(field, place)) return [];
  if (kind === "border") return borderLines(field, place).flat();
  if (kind === "text" && mark) return boxOf(layText(field, place, mark as TextMark)).map((p) => toSheet(field, p));
  if (kind !== "fill") return [];
  return outlineOf(field.lattice, slicesAt(field.lattice, place).cell).map((p) => toSheet(field, p));
}

/** What a mark looks like, or null when its place is not on the sheet at the moment. */
export function markShapes(scene: Scene, key: Key, mark: Mark, drawing: Drawing = "start"): MarkShapes | null {
  if (kindOf(key) === "text") return writtenShapes(scene, key, mark as TextMark, drawing);
  const place = placeOf(key);
  const field = scene.fields.of(place);
  const outline = field ? markOutline(scene.fields, key) : [];
  if (!field || !outline.length) return null;
  const at = mean(outline);
  if (kindOf(key) === "border") {
    const { look } = mark as BorderMark;
    return { shapes: borderShapes(field, place, look, inkUnder(scene, field, place, look.ink)), at };
  }
  const { slices } = slicesAt(field.lattice, place);
  const { look, from } = mark as FillMark;
  return { shapes: paintShapes(look.paint, outline, slices, from, field.unit), at };
}

/** Of the texts on a place of a drawing, the one drawn nearest to a point of the sheet, which a double click there edits. */
export function nearestText(document: DesignDocument, drawing: Drawing, place: Place, at: Point): Key | undefined {
  const scene = sceneOf(document, [drawing]);
  const marks = document.marks(drawing);
  const away = (key: Key) => {
    const shown = writtenShapes(scene, key, marks.get(key) as TextMark, drawing);
    return shown ? Math.hypot(shown.at[0] - at[0], shown.at[1] - at[1]) : Infinity;
  };
  return scene.row(drawing, place).toSorted((a, b) => away(a) - away(b))[0];
}

/** A text, laid out with the others on its place. */
function writtenShapes(scene: Scene, key: Key, mark: TextMark, drawing: Drawing): MarkShapes | null {
  const place = placeOfMark(key, mark);
  const read = readPlace(place);
  const { backing, backingPaint = "#ffffff", ink: own } = mark.look;
  // On a backing of its own, Auto shows on that backing. A backing of the whole place is drawn only in a cell or a piece.
  const onBacking = own === "auto" && (backing === "disc" || backing === "box" || (backing === "place" && (read?.kind === "cell" || read?.kind === "part")))
    ? inkOn(...inksOfPaint(backingPaint).map((one) => (one === "auto" ? SHEET : one)))
    : null;
  if (read?.kind === "free") {
    const laid = layFree(mark, read.at);
    // Without a backing a free text lies on the sheet, so Auto shows on that.
    const ink = onBacking ?? (own === "auto" ? inkOn(SHEET) : own);
    return { shapes: textShapes(laid, mark, ink, { toSheet: (p) => p, unit: 1, paper: SHEET }), at: read.at };
  }
  const field = scene.fields.of(place);
  if (!field || !read || read.kind === "spoke" || !onSheet(field, place)) return null;
  const row = read.kind === "side" || read.kind === "corner"
    ? scene.row(drawing, place).flatMap((other) => {
      const there = other === key ? mark : scene.drawings.map((marks) => marks.get(other)).find(Boolean);
      return there ? [there as TextMark] : [];
    })
    : [mark];
  const laid: Laid = layText(field, place, mark, row.includes(mark) ? row : [...row, mark]);
  const ink = onBacking ?? inkUnder(scene, field, place, own);
  // Only a backing of the whole place needs its outline.
  const under = backing === "place" && (read.kind === "cell" || read.kind === "part")
    ? { outline: outlineOf(field.lattice, read.kind === "cell" ? place : read.cell).map((p) => toSheet(field, p)), slices: slicesAt(field.lattice, place).slices }
    : undefined;
  const cell = read.kind === "cell" ? place : "cell" in read ? read.cell : null;
  const paper = (cell && paperOf(field, cell)) ?? SHEET;
  const shapes = textShapes(laid, mark, ink, { toSheet: (p) => toSheet(field, p), unit: field.unit, under, paper });
  return { shapes, at: toSheet(field, laid.at) };
}

/** Whether a place has a position at the moment. A clue of a line that is gone has none. */
function onSheet(field: Field, place: Place): boolean {
  const { lattice } = field;
  const read = readPlace(place);
  if (read?.kind === "side" || read?.kind === "half") {
    return lattice.beside(read.kind === "half" ? read.side : place).some((cell) => lattice.corners(cell).length > 0);
  }
  if (read?.kind === "corner") return lattice.cells(place).some((cell) => lattice.corners(cell).length > 0);
  return read !== null && read.kind !== "free" && lattice.corners(read.cell).length > 0;
}

/** The marks that take their colour from a cell: those on its sides, their halves and its spokes. */
export function marksOnCell(fields: Fields, cell: Cell): Key[] {
  const field = fields.of(cell);
  if (!field) return [];
  const { lattice } = field;
  const spokes = Array.from({ length: slicesOf(lattice, cell) }, (_, spoke) => spokeName(cell, spoke));
  const sides = sidesOf(lattice, cell).flatMap((side) => [side, halfName(side, 0), halfName(side, 1)]);
  return [...sides, ...spokes].map((place) => `border|${place}`);
}

/** The cell that a fill belongs to. */
export function cellOfFill(key: Key): Cell | null {
  const read = kindOf(key) === "fill" ? readPlace(placeOf(key)) : null;
  return read?.kind === "cell" || read?.kind === "part" ? read.cell : null;
}
