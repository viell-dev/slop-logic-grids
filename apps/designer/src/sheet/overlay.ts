/** What helps while drawing: a faint look at the next mark, the cursor of the keyboard, and the dots near the pointer. */
import { SHEET } from "../document/inks";
import { placeOf, type Mark } from "../document/design";
import { slicesAt, type Edit } from "../document/fills";
import { toField, toSheet, type Field } from "../geometry/fields";
import type { Place, Point } from "../geometry/names";
import { around, distance, outlineOf, sliceOutline } from "../geometry/shape";
import { markShapes } from "./markShapes";
import type { Scene } from "./scene";
import { group, path, type Shape } from "./shapes";
import { circlePath, closedPath, pixels } from "./units";

const HIGHLIGHT = "#d97a06";

/** What a click would leave behind, faintly. Where it would only erase, what is there grows pale. */
export function previewShapes(scene: Scene, edits: readonly Edit[]): Shape[] {
  const added = edits.filter((edit): edit is { key: string; value: Mark } => edit.value !== undefined);
  if (added.length) {
    return [group(added.flatMap(({ key, value }) => markShapes(scene, key, value)?.shapes ?? []), { opacity: 0.4 })];
  }
  return edits.flatMap(({ key }) => {
    const place = placeOf(key);
    const field = scene.fields.of(place);
    return field ? [path(closedPath(pieceOutline(field, place)), { fill: field.grid.look.paper ?? SHEET, "fill-opacity": 0.55 })] : [];
  });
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
