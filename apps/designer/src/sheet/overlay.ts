/** What helps while drawing: a faint look at the next mark, the cursor of the keyboard, and the dots near the pointer. */
import { SHEET } from "../document/inks";
import { placeOf, type Mark } from "../document/design";
import { slicesAt, type Edit } from "../document/fills";
import { toField, toSheet, type Field, type Fields } from "../geometry/fields";
import type { Cell, Point } from "../geometry/names";
import { around, distance, outlineOf, sliceOutline } from "../geometry/shape";
import { markOutline, markShapes } from "./markShapes";
import { group, path, type Shape } from "./shapes";
import { circlePath, closedPath, pixels } from "./units";

const HIGHLIGHT = "#d97a06";

/** What a click would leave behind, faintly. Where it would only erase, what is there grows pale. */
export function previewShapes(fields: Fields, edits: readonly Edit[]): Shape[] {
  const added = edits.filter((edit): edit is { key: string; value: Mark } => edit.value !== undefined);
  if (added.length) {
    return [group(added.flatMap(({ key, value }) => markShapes(fields, key, value)?.shapes ?? []), { opacity: 0.4 })];
  }
  return edits.flatMap(({ key }) => {
    const place = placeOf(key);
    const field = fields.of(place);
    if (!field) return [];
    const { slices } = slicesAt(field.lattice, place);
    const outline = sliceOutline(markOutline(fields, key), slices[0]!, slices.at(-1)!);
    return [path(closedPath(outline), { fill: field.grid.look.paper ?? SHEET, "fill-opacity": 0.55 })];
  });
}

/** The cell where the keyboard draws. */
export function cursorShapes(field: Field, cell: Cell, drawing: boolean): Shape[] {
  const d = closedPath(outlineOf(field.lattice, cell).map((p) => toSheet(field, p)));
  return [
    path(d, { fill: "none", stroke: "#ffffff", "stroke-width": pixels(0.1 * field.unit), "stroke-linejoin": "round" }),
    path(d, {
      fill: "none", stroke: HIGHLIGHT, "stroke-width": pixels(0.05 * field.unit), "stroke-linejoin": "round",
      ...(drawing ? {} : { "stroke-dasharray": `${pixels(0.12 * field.unit)} ${pixels(0.08 * field.unit)}` }),
    }),
  ];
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
