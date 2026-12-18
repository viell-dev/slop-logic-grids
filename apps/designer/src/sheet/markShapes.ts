import { kindOf, placeOf, type AreaMark, type BorderMark, type FillMark, type Key, type LineMark, type Mark, type SymbolMark, type TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { slicesAt } from "../document/fills";
import { inksOfPaint, SHEET } from "../document/inks";
import { toSheet, type Field, type Fields } from "../geometry/fields";
import { halfName, readPlace, spokeName, type Cell, type Place, type Point } from "../geometry/names";
import { outlinesOf } from "../geometry/outline";
import { add, mean, outlineOf, pointOf, scale, sidesOf, slicesOf, subtract, widthOf } from "../geometry/shape";
import { outlineShapes, washShapes } from "./areaShapes";
import { borderLines, borderShapes } from "./borderShapes";
import { inkOn } from "./contrast";
import { paperOf } from "./gridShapes";
import { paintShapes } from "./paintShapes";
import { lineShapes } from "./lineShapes";
import { gapsOn, inkUnder, inkUnderAll, marksOf, onSide, rowOrder, sceneOf, type Scene } from "./scene";
import { path, type Shape } from "./shapes";
import { symbolShapes } from "./symbolShapes";
import { boxOf, layFree, layRow, layText, textShapes, type Laid, type RowMark } from "./textShapes";
import { openPath, pixels } from "./units";

/** One mark, drawn: where it belongs on the sheet and what it looks like. */
export interface MarkShapes { shapes: Shape[]; at: Point }

/** What lies above what, from the bottom up. */
export const LAYERS = [
  "paper", "start wash", "start fill", "end wash", "end fill", "printed", "start area", "start line", "start border", "start symbol", "end area", "end line",
  "end border", "end symbol", "start text", "end text",
] as const;
export type Layer = (typeof LAYERS)[number];

const DRAWN = new Set(["fill", "border", "line", "symbol", "text", "area"]);

/**
 * The layer of a mark, or null for a kind that this version of the sheet does not draw yet. The wash of an area lies
 * under the fills, so that a shaded cell shows in a tinted region, and its outline above the printed lines.
 */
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
  if (kind === "line") return (mark && linePoints(fields, mark as LineMark)?.flat()) ?? [];
  if (kind === "area") return (mark && areaRims(fields, mark as AreaMark)?.rims.flat()) ?? [];
  const read = readPlace(place);
  if (kind === "text" && read?.kind === "free" && mark) return boxOf(layFree(mark as TextMark, read.at));
  if (kind === "symbol" && read?.kind === "free" && mark) return squareAround(read.at, (mark as SymbolMark).look.size);
  const field = fields.of(place);
  if (!field || !onSheet(field, place)) return [];
  if (kind === "border") return borderLines(field, place).flat();
  if (kind === "text" && mark) return boxOf(layText(field, place, mark as TextMark)).map((p) => toSheet(field, p));
  if (kind === "symbol" && mark) return squareAround(pointOf(field.lattice, place), (mark as SymbolMark).look.size).map((p) => toSheet(field, p));
  if (kind !== "fill") return [];
  return outlineOf(field.lattice, slicesAt(field.lattice, place).cell).map((p) => toSheet(field, p));
}

const squareAround = ([x, y]: Point, size: number): Point[] =>
  [[x - size / 2, y - size / 2], [x + size / 2, y - size / 2], [x + size / 2, y + size / 2], [x - size / 2, y + size / 2]];

/** What a mark looks like, or null when its place is not on the sheet at the moment. */
export function markShapes(scene: Scene, key: Key, mark: Mark, drawing: Drawing = "start"): MarkShapes | null {
  if (kindOf(key) === "line") return lineMarkShapes(scene, mark as LineMark);
  if (kindOf(key) === "area") {
    const parts = areaParts(scene, mark as AreaMark);
    return parts && { shapes: [...parts.wash, ...parts.outline], at: parts.at };
  }
  if (kindOf(key) === "text") return writtenShapes(scene, key, mark as TextMark, drawing);
  if (kindOf(key) === "symbol") return symbolMarkShapes(scene, key, mark as SymbolMark, drawing);
  const place = placeOf(key);
  const field = scene.fields.of(place);
  const outline = field ? markOutline(scene.fields, key) : [];
  if (!field || !outline.length) return null;
  const at = mean(outline);
  if (kindOf(key) === "border") {
    const { look } = mark as BorderMark;
    const read = readPlace(place);
    const gaps = read?.kind === "side" ? gapsOn(scene, place) : read?.kind === "half" ? gapsOn(scene, read.side) : [];
    return { shapes: borderShapes(field, place, look, inkUnder(scene, field, place, look.ink), gaps), at };
  }
  const { slices } = slicesAt(field.lattice, place);
  const { look, from } = mark as FillMark;
  return { shapes: paintShapes(look.paint, outline, slices, from, field.unit), at };
}

/** The rims of an area's cells on the sheet, or null when none of them is there at the moment. */
function areaRims(fields: Fields, area: AreaMark) {
  const field = fields.of(area.cells[0]!);
  // A cell that is gone with its line of cells has no position, and the rest of the area is drawn without it.
  const cells = field ? area.cells.filter((cell) => field.lattice.corners(cell).length) : [];
  if (!field || !cells.length) return null;
  const rims = outlinesOf(field.lattice, cells).map((rim) => rim.map(({ point }) => toSheet(field, point)));
  return { field, cells, rims, inner: (widthOf(field.lattice, cells[0]!) / 2) * field.unit, unit: field.unit };
}

/** An area in two parts: its wash, which lies with the fills, and its outline, which lies above the printed lines. */
export function areaParts(scene: Scene, area: AreaMark): { wash: Shape[]; outline: Shape[]; at: Point } | null {
  const rims = areaRims(scene.fields, area);
  if (!rims) return null;
  const ink = inkUnderAll(scene, rims.cells.map((cell) => [rims.field, cell] as const), area.look.ink);
  return { wash: washShapes(area.look, rims), outline: outlineShapes(area.look, rims, ink), at: rims.rims[0]![0]! };
}

/** Where the stops of a line lie on the sheet, run by run, or null when one of them is not there at the moment. */
function linePoints(fields: Fields, line: LineMark): Point[][] | null {
  const points: Point[][] = [];
  for (const run of line.runs) {
    const own: Point[] = [];
    for (const stop of run) {
      const read = readPlace(stop);
      const field = fields.of(stop);
      if (read?.kind === "free") own.push(read.at);
      else if (field && onSheet(field, stop)) own.push(toSheet(field, pointOf(field.lattice, stop)));
      else return null;
    }
    points.push(own);
  }
  return points;
}

/** The grid or clue block of each stop of a line that has one. */
export const stopsOnGrids = (fields: Fields, line: LineMark): [Field, Place][] =>
  line.runs.flat().flatMap((stop) => {
    const field = fields.of(stop);
    return field ? [[field, stop] as [Field, Place]] : [];
  });

/** A line, in the cells of the grid it starts on. Auto shows on everything it runs over. */
function lineMarkShapes(scene: Scene, line: LineMark): MarkShapes | null {
  const points = linePoints(scene.fields, line);
  if (!points) return null;
  const unit = scene.fields.of(line.runs[0]![0]!)?.unit ?? 1;
  const ink = inkUnderAll(scene, stopsOnGrids(scene.fields, line), line.look.ink);
  return { shapes: lineShapes(line.look, points, unit, ink), at: points[0]![0]! };
}

/** Of the texts on a place of a drawing, the one drawn nearest to a point of the sheet, which a double click there edits. */
export function nearestText(document: DesignDocument, drawing: Drawing, place: Place, at: Point): Key | undefined {
  const scene = sceneOf(document, [drawing]);
  const marks = document.marks(drawing);
  const away = (key: Key) => {
    const shown = writtenShapes(scene, key, marks.get(key) as TextMark, drawing);
    return shown ? Math.hypot(shown.at[0] - at[0], shown.at[1] - at[1]) : Infinity;
  };
  return scene.row(drawing, place).filter((key) => kindOf(key) === "text").toSorted((a, b) => away(a) - away(b))[0];
}

/** The symbols and texts of the row that a mark stands in, with the mark in its place, also one that is not drawn yet. */
function rowWith(scene: Scene, drawing: Drawing, place: Place, key: Key, mark: RowMark): { keys: Key[]; marks: RowMark[] } {
  const own = marksOf(scene, drawing);
  const listed = scene.row(drawing, place);
  const keys = (listed.includes(key) ? listed : [...listed, key].sort(rowOrder)).filter((other) => other === key || own?.has(other));
  return { keys, marks: keys.map((other) => (other === key ? mark : (own!.get(other) as RowMark))) };
}

/** A symbol, in its place or in the row of its side or corner. On a side it may bend the line beneath into its shape. */
function symbolMarkShapes(scene: Scene, key: Key, mark: SymbolMark, drawing: Drawing): MarkShapes | null {
  const place = placeOfMark(key, mark);
  const read = readPlace(place);
  const { ink, size } = mark.look;
  if (read?.kind === "free") {
    const placing = { at: read.at, size, ink: ink === "auto" ? inkOn(SHEET) : ink, paper: SHEET };
    return { shapes: symbolShapes(mark, placing), at: read.at };
  }
  const field = scene.fields.of(place);
  if (!field || !read || read.kind === "spoke" || read.kind === "half" || !onSheet(field, place)) return null;
  const cell = read.kind === "cell" ? place : "cell" in read ? read.cell : null;
  const paper = (cell && paperOf(field, cell)) ?? SHEET;
  let [at, scaled] = [pointOf(field.lattice, place), size];
  if (read.kind === "side" || read.kind === "corner") {
    const row = rowWith(scene, drawing, place, key, mark);
    const { marks, shrink } = layRow(field, place, row.marks);
    [at, scaled] = [marks[row.keys.indexOf(key)]!.at, size * shrink];
    const joined = read.kind === "side" ? onSide(scene, field, place, row).find((one) => one.key === key)?.joined : null;
    if (joined) {
      // The bend reaches back along the line by half its width, under the end of the line there, so that they meet
      // without a seam.
      const [first, second] = joined.ends;
      const back = (end: Point, from: Point): Point => add(end, scale(subtract(end, from), joined.width / 2 / Math.max(1e-9, Math.hypot(...subtract(end, from)))));
      const points = [back(first, second), first, joined.tip, second, back(second, first)].map((p) => toSheet(field, p));
      const shape = path(openPath(points), {
        fill: "none", stroke: joined.ink, "stroke-width": pixels(joined.width * field.unit), "stroke-linejoin": "miter", "stroke-linecap": "butt",
      });
      return { shapes: [shape], at: toSheet(field, at) };
    }
  }
  const placing = { at: toSheet(field, at), size: scaled * field.unit, ink: inkUnder(scene, field, place, ink), paper };
  return { shapes: symbolShapes(mark, placing), at: placing.at };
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
  const row = read.kind === "side" || read.kind === "corner" ? rowWith(scene, drawing, place, key, mark).marks : [mark];
  const laid: Laid = layText(field, place, mark, row);
  const ink = onBacking ?? inkUnder(scene, field, place, own);
  // Only a backing of the whole place needs its outline.
  const under = backing === "place" && (read.kind === "cell" || read.kind === "part")
    ? { outline: outlineOf(field.lattice, read.kind === "cell" ? place : read.cell).map((p) => toSheet(field, p)), slices: slicesAt(field.lattice, place).slices }
    : undefined;
  const cell = read.kind === "cell" ? place : "cell" in read ? read.cell : null;
  const paper = (cell && paperOf(field, cell)) ?? SHEET;
  const outline = cell ? outlineOf(field.lattice, cell).map((p) => toSheet(field, p)) : undefined;
  const shapes = textShapes(laid, mark, ink, { toSheet: (p) => toSheet(field, p), unit: field.unit, under, cell: outline, paper });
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
