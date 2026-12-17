/** What helps while drawing: a faint look at the next mark, the cursor of the keyboard, and the dots near the pointer. */
import { SHEET } from "../document/inks";
import { placeOf, type Mark } from "../document/design";
import { slicesAt, type Edit } from "../document/fills";
import { toField, toSheet, type Field } from "../geometry/fields";
import { readPlace, type Place, type Point } from "../geometry/names";
import { add, around, distance, outlineOf, pointOf, scale, sliceOutline, subtract, widthOf } from "../geometry/shape";
import { markShapes } from "./markShapes";
import type { Scene } from "./scene";
import { group, path, type Shape } from "./shapes";
import { circlePath, closedPath, openPath, pixels } from "./units";

const HIGHLIGHT = "#d97a06";

/**
 * What a click on a place would leave there, faintly. Where it would only erase, the place grows pale. What the click
 * writes elsewhere, such as the rest of a fill that a piece is taken out of, looks as it did and is not shown.
 */
export function previewShapes(scene: Scene, edits: readonly Edit[], place: Place): Shape[] {
  if (!edits.length) return [];
  const field = scene.fields.of(place);
  const added = edits.filter((edit): edit is { key: string; value: Mark } => edit.value !== undefined && covers(scene, placeOf(edit.key), place));
  if (added.length) {
    return [group(added.flatMap(({ key, value }) => markShapes(scene, key, value)?.shapes ?? []), { opacity: 0.4 })];
  }
  return field ? [path(closedPath(pieceOutline(field, place)), { fill: field.grid.look.paper ?? SHEET, "fill-opacity": 0.55 })] : [];
}

/** Whether a mark on one place covers another: the same place, or a cell or run of slices that holds all of it. */
function covers(scene: Scene, mark: Place, place: Place): boolean {
  if (mark === place) return true;
  const field = scene.fields.of(place);
  const kinds = [readPlace(mark)?.kind, readPlace(place)?.kind];
  if (!field || !kinds.every((kind) => kind === "cell" || kind === "part")) return false;
  const [outer, inner] = [slicesAt(field.lattice, mark), slicesAt(field.lattice, place)];
  return outer.cell === inner.cell && inner.slices.every((slice) => outer.slices.includes(slice));
}

/** The outline of a cell or a piece of one, on the sheet. */
function pieceOutline(field: Field, place: Place): Point[] {
  const { cell, slices } = slicesAt(field.lattice, place);
  return sliceOutline(outlineOf(field.lattice, cell), slices[0]!, slices.at(-1)!).map((p) => toSheet(field, p));
}

/** Where the keyboard draws: a cell, a piece of one, or the stop where a trace stands. */
export function cursorShapes(field: Field, place: Place, stop: Point | null, drawing: boolean): Shape[] {
  const { unit } = field;
  const d = stop ? circlePath(toSheet(field, stop), 0.16 * unit) : closedPath(pieceOutline(field, place));
  return [
    path(d, { fill: "none", stroke: "#ffffff", "stroke-width": pixels(0.1 * unit), "stroke-linejoin": "round" }),
    path(d, {
      fill: "none", stroke: HIGHLIGHT, "stroke-width": pixels(0.05 * unit), "stroke-linejoin": "round",
      ...(drawing ? {} : { "stroke-dasharray": `${pixels(0.12 * unit)} ${pixels(0.08 * unit)}` }),
    }),
  ];
}

/**
 * The caret of Text: a thin outline of the place it writes in, a small tick inside that points the way typing goes, and a
 * blinking bar where the next character appears. The bar is given on the sheet.
 */
export function caretShapes(field: Field, place: Place, way: Point, bar: { at: Point; height: number } | null): Shape[] {
  const { unit, lattice } = field;
  const line = { fill: "none", stroke: HIGHLIGHT, "stroke-width": pixels(0.035 * unit), "stroke-linejoin": "round", "stroke-linecap": "round" };
  const halo = { ...line, stroke: "#ffffff", "stroke-width": pixels(0.08 * unit) };
  const outline = placeOutline(field, place);
  const shapes: Shape[] = [path(outline, halo), path(outline, line)];
  if (!place.startsWith("@")) {
    // An arrow inside the place points the way that typing goes. A shaft behind its head tells which end leads, also in a
    // triangle.
    const read = readPlace(place);
    const cell = read && "cell" in read ? read.cell : lattice.nearest(pointOf(lattice, place));
    const centre = pointOf(lattice, place);
    const width = cell ? widthOf(lattice, cell) : 0.8;
    const along = (share: number) => add(centre, scale(way, share * width));
    const [tail, back, tip] = [along(0.12), along(0.27), along(0.45)];
    const across = scale([-way[1], way[0]], 0.1 * width);
    const shaft = openPath([tail, back].map((p) => toSheet(field, p)));
    const head = closedPath([tip, add(back, across), subtract(back, across)].map((p) => toSheet(field, p)));
    shapes.push(path(shaft, halo), path(shaft, line));
    shapes.push(path(head, { fill: HIGHLIGHT, stroke: "#ffffff", "stroke-width": pixels(0.02 * unit), "stroke-linejoin": "round" }));
  }
  if (!bar) return shapes;
  const [x, y] = bar.at;
  shapes.push(path(openPath([[x, y - bar.height / 2], [x, y + bar.height / 2]]), {
    stroke: HIGHLIGHT, "stroke-width": pixels(0.04 * unit), "stroke-linecap": "round", class: "blink",
  }));
  return shapes;
}

/** Where a click of Text would put the caret: a faint outline of the place, as the caret draws it. */
export function aimShapes(field: Field, place: Place): Shape[] {
  const d = placeOutline(field, place);
  return [path(d, { fill: "none", stroke: HIGHLIGHT, "stroke-opacity": "0.45", "stroke-width": pixels(0.03 * field.unit), "stroke-linejoin": "round", "stroke-linecap": "round" })];
}

/** The outline of a place for the caret: the cell or piece, a line along a side, or a ring around a point. */
function placeOutline(field: Field, place: Place): string {
  const read = readPlace(place);
  const { lattice, unit } = field;
  if (read?.kind === "free") return circlePath(read.at, 0.1 * unit);
  if (read?.kind === "cell" || read?.kind === "part") return closedPath(pieceOutline(field, place));
  if (read?.kind === "side") {
    const [a, b] = lattice.ends(place).map((corner) => toSheet(field, pointOf(lattice, corner))) as [Point, Point];
    const inset = scale(subtract(b, a), 0.18);
    return openPath([add(a, inset), subtract(b, inset)]);
  }
  return circlePath(toSheet(field, pointOf(lattice, place)), (read?.kind === "spot" ? 0.12 : 0.14) * unit);
}

/** The stops that a stroke can make around the pointer. Those that only Shift adds are larger. */
export function stopShapes(field: Field, stops: readonly { at: Point; added: boolean }[]): Shape[] {
  return stops.map(({ at, added }) => path(circlePath(toSheet(field, at), (added ? 0.075 : 0.045) * field.unit), {
    fill: "#ffffff", stroke: HIGHLIGHT, "stroke-width": pixels(0.035 * field.unit),
  }));
}

/** The snapping places near the pointer that lie outside of the printed cells, fading with the distance. */
export function nearbyDots(field: Field, p: Point, reach = 2.6): Shape[] {
  const own = toField(field, p);
  const first = field.lattice.nearest(own);
  if (!first) return [];
  const cells = new Set([first]);
  const points = new Map<string, Point>();
  for (const cell of cells) {
    for (const corner of field.lattice.corners(cell)) {
      const point = field.lattice.point(corner, cell);
      const away = distance(point, own);
      if (away > reach) continue;
      if (!field.lattice.cells(corner).some((other) => field.cells.has(other))) points.set(corner, point);
      for (const other of around(field.lattice, cell)) if (distance(field.lattice.point(corner, cell), own) < reach) cells.add(other);
    }
  }
  return [...points.values()].map((point) =>
    path(circlePath(toSheet(field, point), 0.032 * field.unit), {
      fill: "#8d8371", "fill-opacity": Math.round(45 * (1 - distance(point, own) / reach)) / 100,
    }));
}
