import type { BorderLook, Dash } from "../document/design";
import { toSheet, type Field } from "../geometry/fields";
import { readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { distance, dot, mean, middle, outlineOf, spokeEnd, subtract } from "../geometry/shape";
import { edgesOf } from "./gridShapes";
import { path, type Shape } from "./shapes";
import { openPath, pixels } from "./units";

/** The lines of a border on the sheet: one for a spoke, a side or half of one, and two where a gap runs along the side. */
export function borderLines(field: Field, place: Place): [Point, Point][] {
  const read = readPlace(place);
  if (read?.kind === "side") return edgesOf(field, place);
  if (read?.kind === "half") return edgesOf(field, read.side).map(([a, b]) => (read.end === 0 ? [a, middle(a, b)] : [middle(a, b), b]));
  const outline = read?.kind === "spoke" ? outlineOf(field.lattice, read.cell) : [];
  if (read?.kind !== "spoke" || !outline.length) return [];
  return [[toSheet(field, spokeEnd(outline, read.spoke)), toSheet(field, mean(outline))]];
}

/** Whether the corners of a cell are right angles. Lines that meet at one join with square ends, others with round ones. */
function isSquare(field: Field, cell: Cell): boolean {
  const outline = outlineOf(field.lattice, cell);
  return outline.length === 4 && outline.every((p, i) =>
    Math.abs(dot(subtract(outline[(i + 1) % 4]!, p), subtract(outline[(i + 3) % 4]!, p))) < 1e-9);
}

/** Dashes and dots that begin and end in the middle of one, so that they go on evenly round a corner. */
function dashes(dash: Dash, width: number, length: number): Shape["attributes"] {
  if (dash === "solid") return {};
  const wanted = dash === "dotted" ? Math.max(2.2 * width, 4) : Math.max(4 * width, 14);
  const step = length / Math.max(1, Math.round(length / wanted));
  const round = (value: number) => Math.round(value * 1000) / 1000;
  if (dash === "dotted") return { "stroke-dasharray": `0 ${round(step)}`, "stroke-linecap": "round" };
  // The ends of a dash reach half a width further.
  const long = Math.max(0.01, step * 0.6 - width);
  return { "stroke-dasharray": `${round(long)} ${round(step - long)}`, "stroke-dashoffset": round(long / 2) };
}

/** One stroke of a border. */
export function strokeShape({ dash, width }: BorderLook, line: [Point, Point], unit: number, ink: string, square: boolean): Shape {
  const wide = pixels(width * unit);
  return path(openPath(line), {
    fill: "none", stroke: ink, "stroke-width": wide, "stroke-linecap": square ? "square" : "round",
    ...(dash === "blank" ? {} : dashes(dash, wide, pixels(distance(...line)))),
  });
}

export function borderShapes(field: Field, place: Place, look: BorderLook, ink: string): Shape[] {
  // The printed line is left out below any border, and a blank one puts nothing in its place.
  if (look.dash === "blank") return [];
  const read = readPlace(place);
  const side = read?.kind === "side" ? place : read?.kind === "half" ? read.side : null;
  const square = side !== null && field.lattice.beside(side).every((cell) => isSquare(field, cell));
  return borderLines(field, place).map((line) => strokeShape(look, line, field.unit, ink, square));
}
