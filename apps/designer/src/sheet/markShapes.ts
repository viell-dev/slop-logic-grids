import { kindOf, placeOf, type AreaMark, type BorderMark, type FillMark, type Key, type LineMark, type Mark, type Paint, type SymbolMark, type TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { slicesAt } from "../document/fills";
import { inksOfPaint, SHEET } from "../document/inks";
import { toSheet, type Field, type Fields } from "../geometry/fields";
import { halfName, readPlace, spokeName, spotName, type Cell, type Place, type Point } from "../geometry/names";
import { outlinesOf } from "../geometry/outline";
import { add, mean, outlineOf, pointOf, scale, sidesOf, slicesOf, subtract, widthOf } from "../geometry/shape";
import { outlineShapes, washShapes } from "./areaShapes";
import { borderLines, borderShapes } from "./borderShapes";
import { inkOn } from "./contrast";
import { paperOf } from "./gridShapes";
import { areaOf, insetBy } from "./outlinePath";
import { EDGE, paintShapes } from "./paintShapes";
import { lineShapes } from "./lineShapes";
import { crowdAt, gapsOn, inkUnder, inkUnderAll, interrupts, marksOf, onSide, rowMarks, rowOrder, sceneOf, type Scene } from "./scene";
import { path, type Shape } from "./shapes";
import { symbolShapes } from "./symbolShapes";
import { boxOf, isRound, layFree, layRow, layText, ROOM, textShapes, type Laid, type RowMark } from "./textShapes";
import { openPath, pixels, UNIT } from "./units";

/** One mark, drawn: where it belongs on the sheet and what it looks like. */
export interface MarkShapes { shapes: Shape[]; at: Point }
/** A mark with the part of it apart that lies with the fills: the wash of an area, and a backing that fills the whole place of a text. */
export interface MarkParts extends MarkShapes { under: Shape[] }

/** What lies above what, from the bottom up. The guides help while editing, and no picture of the design has them. */
export const LAYERS = [
  "paper", "guides", "start wash", "start fill", "start backing", "end wash", "end fill", "end backing", "printed", "start area", "start line", "start border",
  "start symbol", "end area", "end line", "end border", "end symbol", "start text", "end text",
] as const;
export type Layer = (typeof LAYERS)[number];

const DRAWN = new Set(["fill", "border", "line", "symbol", "text", "area"]);

/**
 * The layer of a mark, or null for a kind that this version of the sheet does not draw yet. The outline of an area lies
 * above the printed lines, and a text above everything.
 */
export function layerOf(drawing: Drawing, key: Key): Layer | null {
  const kind = kindOf(key);
  return DRAWN.has(kind) ? (`${drawing} ${kind}` as Layer) : null;
}

/**
 * The layer of the part of a mark that lies with the fills. The wash of an area lies under them, so that a shaded cell shows
 * in a tinted region. The backing of a whole place lies over them, and under the lines and borders as they do.
 */
export function layerUnder(drawing: Drawing, key: Key): Layer | null {
  const kind = kindOf(key);
  return kind === "area" ? `${drawing} wash` : kind === "text" ? `${drawing} backing` : null;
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

/** What a mark looks like as a whole, or null when its place is not on the sheet at the moment. */
export function markShapes(scene: Scene, key: Key, mark: Mark, drawing: Drawing = "start"): MarkShapes | null {
  const parts = markParts(scene, key, mark, drawing);
  return parts && { shapes: [...parts.under, ...parts.shapes], at: parts.at };
}

/** A mark in the parts that lie in different layers, or null when its place is not on the sheet at the moment. */
export function markParts(scene: Scene, key: Key, mark: Mark, drawing: Drawing = "start"): MarkParts | null {
  if (kindOf(key) === "area") return areaParts(scene, mark as AreaMark);
  if (kindOf(key) === "text") return writtenParts(scene, key, mark as TextMark, drawing);
  const shown = shapesOf(scene, key, mark, drawing);
  return shown && { ...shown, under: [] };
}

function shapesOf(scene: Scene, key: Key, mark: Mark, drawing: Drawing): MarkShapes | null {
  if (kindOf(key) === "line") return lineMarkShapes(scene, mark as LineMark);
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
  const { look, from } = mark as FillMark;
  return { shapes: placePaint(field, place, look.paint, from), at };
}

/** How wide the line is that paint leaves free between two slots of a clue block, in cells. */
const SEAM = 0.03;

/**
 * Paint on a cell or a piece of one. In a clue block it keeps clear of the sides of its slot, so that two clues of one
 * colour stay two, and the line between their slots lies between them.
 */
function placePaint(field: Field, place: Place, paint: Paint, from: number | undefined): Shape[] {
  const { lattice, unit, block } = field;
  const { cell, slices } = slicesAt(lattice, place);
  const outline = outlineOf(lattice, cell).map((p) => toSheet(field, p));
  const free = block ? (SEAM * unit + EDGE / UNIT) / 2 : 0;
  return paintShapes(paint, insetBy(outline, free, Math.sign(areaOf(outline))), slices, from, unit);
}

/** The rims of an area's cells on the sheet, or null when none of them is there at the moment. */
export function areaRims(fields: Fields, area: AreaMark) {
  const field = fields.of(area.cells[0]!);
  // A cell that is gone with its line of cells has no position, and the rest of the area is drawn without it.
  const cells = field ? area.cells.filter((cell) => field.lattice.corners(cell).length) : [];
  if (!field || !cells.length) return null;
  const rims = outlinesOf(field.lattice, cells).map((rim) => rim.map(({ point }) => toSheet(field, point)));
  return { field, cells, rims, inner: (widthOf(field.lattice, cells[0]!) / 2) * field.unit, unit: field.unit };
}

/** An area in two parts: its wash, and its outline. */
function areaParts(scene: Scene, area: AreaMark): MarkParts | null {
  const rims = areaRims(scene.fields, area);
  if (!rims) return null;
  const ink = inkUnderAll(scene, rims.cells.map((cell) => [rims.field, cell] as const), area.look.ink);
  const boxes = area.look.outline === "none" ? [] : partings(scene, rims.field, rims.cells, area.look.width);
  return { under: washShapes(area.look, rims), shapes: outlineShapes(area.look, rims, ink, boxes), at: rims.rims[0]![0]! };
}

/**
 * The convex outlines on the sheet that part the outline of an area over some cells: around the texts with a halo in the
 * cells and on their spots, as the total of a cage has, and around the marks on their sides and corners that interrupt
 * the lines there. Each leaves 0.05 of a cell of room, and half of the outline's width.
 */
function partings(scene: Scene, field: Field, cells: readonly Cell[], width: number): Point[][] {
  const { lattice } = field;
  const room = ROOM + width / 2;
  const box = (at: Point, way: Point, half: Point): Point[] =>
    ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) =>
      add(at, [x * half[0] * way[0] - y * half[1] * way[1], x * half[0] * way[1] + y * half[1] * way[0]]));
  const circle = (at: Point, radius: number): Point[] => Array.from({ length: CIRCLE }, (_, i) => {
    const angle = (2 * Math.PI * i) / CIRCLE;
    return add(at, [radius * Math.cos(angle), radius * Math.sin(angle)]);
  });
  const borders = new Set(cells.flatMap((cell) => [...lattice.corners(cell), ...sidesOf(lattice, cell)]));
  return scene.shown.flatMap((drawing) => {
    const halos = cells.flatMap((cell) => [cell, ...lattice.corners(cell).flatMap((_, i) => [spotName(cell, 2 * i), spotName(cell, 2 * i + 1)])]
      .flatMap((place) => rowMarks(scene, drawing, place).marks.flatMap((mark): Point[][] => {
        if (!("text" in mark) || mark.look.backing !== "halo") return [];
        const laid = layText(field, place, mark, [mark], undefined, crowdAt(scene, drawing, field, place));
        const [low, , high] = boxOf(laid) as [Point, Point, Point, Point];
        const turn = ((mark.turn ?? 0) * Math.PI) / 180;
        return [box(laid.at, [Math.cos(turn), Math.sin(turn)], [(high[0] - low[0]) / 2 + room, (high[1] - low[1]) / 2 + room])];
      })));
    const rows = [...borders].flatMap((place) => {
      const { marks } = rowMarks(scene, drawing, place);
      if (!marks.some(interrupts)) return [];
      const { marks: laid, way } = layRow(field, place, marks);
      return laid.flatMap(({ at, extent, across }, i) => (!interrupts(marks[i]!) ? [] : isRound(marks[i]!)
        ? [circle(at, across / 2 + room)] : [box(at, way, [extent / 2 + room, across / 2 + room])]));
    });
    return [...halos, ...rows].map((outline) => outline.map((p) => toSheet(field, p)));
  });
}

/** How many sides stand in for a circle that parts an outline. */
const CIRCLE = 32;

/** Where the stops of a line lie on the sheet, run by run, or null when one of them is not there at the moment. */
export function linePoints(fields: Fields, line: LineMark): Point[][] | null {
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
    const shown = writtenParts(scene, key, marks.get(key) as TextMark, drawing);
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

/** Where a symbol stands on the sheet and how large it is there, or null when its place is not there at the moment. */
export function symbolOnSheet(scene: Scene, key: Key, mark: SymbolMark, drawing: Drawing): { at: Point; size: number } | null {
  const place = placeOfMark(key, mark);
  const read = readPlace(place);
  if (read?.kind === "free") return { at: read.at, size: mark.look.size };
  const field = scene.fields.of(place);
  if (!field || !read || read.kind === "spoke" || read.kind === "half" || !onSheet(field, place)) return null;
  if (read.kind !== "side" && read.kind !== "corner") return { at: toSheet(field, pointOf(field.lattice, place)), size: mark.look.size * field.unit };
  const row = rowWith(scene, drawing, place, key, mark);
  const { marks, shrink } = layRow(field, place, row.marks);
  return { at: toSheet(field, marks[row.keys.indexOf(key)]!.at), size: mark.look.size * shrink * field.unit };
}

/** A symbol, in its place or in the row of its side or corner. On a side it may bend the line beneath into its shape. */
function symbolMarkShapes(scene: Scene, key: Key, mark: SymbolMark, drawing: Drawing): MarkShapes | null {
  const place = placeOfMark(key, mark);
  const read = readPlace(place);
  const { ink } = mark.look;
  const placed = symbolOnSheet(scene, key, mark, drawing);
  if (!placed || !read) return null;
  const { at } = placed;
  const field = scene.fields.of(place);
  if (!field) return { shapes: symbolShapes(mark, { ...placed, ink: ink === "auto" ? inkOn(SHEET) : ink, paper: SHEET }), at };
  const joined = read.kind === "side" ? onSide(scene, field, place, rowWith(scene, drawing, place, key, mark)).find((one) => one.key === key)?.joined : null;
  if (joined) {
    // The bend reaches back along the line by half its width, under the end of the line there, so that they meet
    // without a seam.
    const [first, second] = joined.ends;
    const back = (end: Point, from: Point): Point => add(end, scale(subtract(end, from), joined.width / 2 / Math.max(1e-9, Math.hypot(...subtract(end, from)))));
    const points = [back(first, second), first, joined.tip, second, back(second, first)].map((p) => toSheet(field, p));
    const shape = path(openPath(points), {
      fill: "none", stroke: joined.ink, "stroke-width": pixels(joined.width * field.unit), "stroke-linejoin": "miter", "stroke-linecap": "butt",
    });
    return { shapes: [shape], at };
  }
  const cell = "cell" in read ? read.cell : null;
  const paper = (cell && paperOf(field, cell)) ?? SHEET;
  return { shapes: symbolShapes(mark, { ...placed, ink: inkUnder(scene, field, place, ink), paper }), at };
}

/** A text as it is laid out on its place, in the units of its grid or of the sheet, or null when its place is not there at the moment. */
export function textOnSheet(scene: Scene, key: Key, mark: TextMark, drawing: Drawing): { laid: Laid; field: Field | null } | null {
  const place = placeOfMark(key, mark);
  const read = readPlace(place);
  if (read?.kind === "free") return { laid: layFree(mark, read.at), field: null };
  const field = scene.fields.of(place);
  if (!field || !read || read.kind === "spoke" || !onSheet(field, place)) return null;
  const row = read.kind === "side" || read.kind === "corner" ? rowWith(scene, drawing, place, key, mark).marks : [mark];
  return { laid: layText(field, place, mark, row, undefined, crowdAt(scene, drawing, field, place)), field };
}

/** A text, laid out with the others on its place, and the paint of the place where that is its backing. */
function writtenParts(scene: Scene, key: Key, mark: TextMark, drawing: Drawing): MarkParts | null {
  const place = placeOfMark(key, mark);
  const read = readPlace(place);
  const { backing, backingPaint = "#ffffff", ink: own } = mark.look;
  // A backing of the whole place is drawn only in a cell or a piece.
  const fills = backing === "place" && (read?.kind === "cell" || read?.kind === "part");
  // On a backing of its own, Auto shows on that backing.
  const onBacking = own === "auto" && (backing === "disc" || backing === "box" || fills)
    ? inkOn(...inksOfPaint(backingPaint).map((one) => (one === "auto" ? SHEET : one)))
    : null;
  const written = textOnSheet(scene, key, mark, drawing);
  if (!written || !read) return null;
  const { laid, field } = written;
  if (!field) {
    // Without a backing a free text lies on the sheet, so Auto shows on that.
    const ink = onBacking ?? (own === "auto" ? inkOn(SHEET) : own);
    return { shapes: textShapes(laid, mark, ink, { toSheet: (p) => p, unit: 1, paper: SHEET }), under: [], at: laid.at };
  }
  const ink = onBacking ?? inkUnder(scene, field, place, own);
  const cell = "cell" in read ? read.cell : null;
  const paper = (cell && paperOf(field, cell)) ?? SHEET;
  const outline = cell ? outlineOf(field.lattice, cell).map((p) => toSheet(field, p)) : undefined;
  const shapes = textShapes(laid, mark, ink, { toSheet: (p) => toSheet(field, p), unit: field.unit, cell: outline, paper });
  return { shapes, under: fills ? placePaint(field, place, backingPaint, mark.from) : [], at: toSheet(field, laid.at) };
}

/** Whether a place has a position at the moment. A clue of a line that is gone has none. */
export function onSheet(field: Field, place: Place): boolean {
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
