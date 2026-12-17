import type { ClueBlock, GridLook } from "../document/design";
import type { Field } from "../geometry/fields";
import { toSheet } from "../geometry/fields";
import type { Cell, Point } from "../geometry/names";
import { outlinesOf, type Turn } from "../geometry/outline";
import { centreOf, outlineOf, sidesOf } from "../geometry/shape";
import { path, type Shape } from "./shapes";
import { circlePath, closedPath, openPath, pixels } from "./units";

const FRAME = "#1a2030";
const LINE = "#a7adb8";
const DOTTED = "#b7ab94";
const DOT = "#8d8371";
const TRAY = "#e9e3d3";

/** Marks and printed lines are drawn in blocks of this many units, so that a change repaints little. */
export const BLOCK = 10;
export const blockAt = ([x, y]: Point): string => `${Math.floor(x / BLOCK)} ${Math.floor(y / BLOCK)}`;

export interface GridShapes {
  paper: Shape[];
  /** The dots and lines by block, and the frame, which is one piece. */
  printed: Map<string, Shape[]>;
}

/** What a grid or clue block shows before anything is drawn on it. */
export function gridShapes(field: Field): GridShapes {
  const point = (p: Point) => toSheet(field, p);
  if (field.block) return boxes(field, field.block);
  const { look } = field.grid;
  const outlines = look.paper || look.frame !== "none" ? outlinesOf(field.lattice, field.cells) : [];
  const whole = outlines.map((turns) => closedPath(turns.map((turn) => point(turn.point)))).join("");
  const printed = new Map<string, Shape[]>();
  const put = (block: string, ...shapes: Shape[]) => printed.set(block, [...(printed.get(block) ?? []), ...shapes]);

  if (look.lines !== "none") for (const [block, shapes] of lines(field, look, look.lines)) put(block, ...shapes);
  if (look.dots) for (const [block, d] of dots(field)) put(block, path(d, { fill: DOT }));
  if (look.frame === "corners") put("frame", corners(field, outlines));
  else if (look.frame !== "none") {
    const width = (look.frame === "heavy" ? 0.065 : 0.025) * field.unit;
    put("frame", path(whole, { fill: "none", stroke: FRAME, "stroke-width": pixels(width), "stroke-linejoin": "miter" }));
  }
  return {
    paper: look.paper ? [path(whole, { fill: look.paper, "fill-rule": "evenodd" })] : [],
    printed,
  };
}

/** The sides between two printed cells. At a gap the line is printed on both of its edges. */
function lines(field: Field, look: GridLook, style: "dotted" | "solid"): Map<string, Shape[]> {
  const { lattice, cells, unit } = field;
  const paths = new Map<string, { plain: string; heavy: string }>();
  const done = new Set<string>();
  for (const cell of cells) {
    const outline = outlineOf(lattice, cell);
    sidesOf(lattice, cell).forEach((side, i) => {
      const others = lattice.beside(side);
      if (others.length < 2 || !others.every((other) => cells.has(other))) return;
      const ends = [outline[i]!, outline[(i + 1) % outline.length]!].map((p) => toSheet(field, p));
      const d = openPath(ends[0]!.join() < ends[1]!.join() ? ends : ends.toReversed());
      if (done.has(d)) return;
      done.add(d);
      const block = blockAt(ends[0]!);
      const entry = paths.get(block) ?? { plain: "", heavy: "" };
      paths.set(block, entry);
      entry[isHeavy(field, look.heavyEvery, others as [Cell, Cell]) ? "heavy" : "plain"] += d;
    });
  }
  const colour: Shape["attributes"] = style === "dotted" ? { stroke: DOTTED, "stroke-dasharray": dashes(unit) } : { stroke: LINE };
  return new Map([...paths].map(([block, { plain, heavy }]) => {
    const shapes: Shape[] = [];
    if (plain) shapes.push(path(plain, { fill: "none", ...colour, "stroke-width": pixels(0.026 * unit) }));
    if (heavy) shapes.push(path(heavy, { fill: "none", stroke: FRAME, "stroke-width": pixels(0.034 * unit), "stroke-linecap": "square" }));
    return [block, shapes];
  }));
}

/** Eight dashes to a side that begins and ends with half a space, so that they go on evenly from cell to cell. */
const dashes = (unit: number): string => {
  const step = pixels(unit) / 8;
  return `0 ${step * 0.3} ${step * 0.4} ${step * 0.3}`;
};

/** A side is heavier when the lines of cells on both of its sides are n apart, counted from the first printed one. */
function isHeavy(field: Field, every: number | undefined, [a, b]: [Cell, Cell]): boolean {
  if (!every) return false;
  return field.lattice.axes.some((axis) => {
    const [low, high] = [field.lattice.lane(a, axis), field.lattice.lane(b, axis)].sort((x, y) => x - y) as [number, number];
    return high - low === 1 && (high - firstLane(field, axis)) % every === 0;
  });
}

const firstLanes = new WeakMap<Field, Map<string, number>>();
function firstLane(field: Field, axis: string): number {
  const known = firstLanes.get(field) ?? new Map<string, number>();
  firstLanes.set(field, known);
  if (!known.has(axis)) known.set(axis, [...field.cells].reduce((least, cell) => Math.min(least, field.lattice.lane(cell, axis)), Infinity));
  return known.get(axis)!;
}

function dots(field: Field): Map<string, string> {
  const paths = new Map<string, string>();
  const done = new Set<string>();
  for (const cell of field.cells) {
    for (const own of outlineOf(field.lattice, cell)) {
      const p = toSheet(field, own);
      const name = p.map((value) => value.toFixed(4)).join();
      if (done.has(name)) continue;
      done.add(name);
      const block = blockAt(p);
      paths.set(block, (paths.get(block) ?? "") + circlePath(p, 0.036 * field.unit));
    }
  }
  return paths;
}

/** Short strokes along both sides of every corner where the outline turns. */
function corners(field: Field, outlines: readonly Turn[][]): Shape {
  const reach = 0.3;
  const toward = (a: Point, b: Point): Point => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [a[0] + ((b[0] - a[0]) / length) * reach, a[1] + ((b[1] - a[1]) / length) * reach];
  };
  const d = outlines.flatMap((turns) => turns.map((turn, i) => {
    const before = turns[(i + turns.length - 1) % turns.length]!.point;
    const after = turns[(i + 1) % turns.length]!.point;
    const [ax, ay] = [turn.point[0] - before[0], turn.point[1] - before[1]];
    const [bx, by] = [after[0] - turn.point[0], after[1] - turn.point[1]];
    if (Math.abs(ax * by - ay * bx) < 1e-9) return "";
    return openPath([toward(turn.point, before), turn.point, toward(turn.point, after)].map((p) => toSheet(field, p)));
  })).join("");
  return path(d, { fill: "none", stroke: FRAME, "stroke-width": pixels(0.065 * field.unit) });
}

/**
 * The slots of a clue block as trays, as boxes, or not at all. What fills them is paper, under the marks, and only the
 * lines of the boxes are printed over them.
 */
function boxes(field: Field, { look }: ClueBlock): GridShapes {
  const printed = new Map<string, Shape[]>();
  if (look.boxes === "none") return { paper: [], printed };
  const inset = look.boxes === "tray" ? 0.94 : 1;
  let paper = "";
  for (const cell of field.cells) {
    const centre = centreOf(field.lattice, cell);
    const outline = closedPath(outlineOf(field.lattice, cell).map((p) =>
      toSheet(field, [centre[0] + (p[0] - centre[0]) * inset, centre[1] + (p[1] - centre[1]) * inset])));
    paper += outline;
    if (look.boxes === "tray") continue;
    const block = blockAt(toSheet(field, centre));
    const line = path(outline, { fill: "none", stroke: LINE, "stroke-width": pixels(0.026 * field.unit) });
    printed.set(block, [...(printed.get(block) ?? []), line]);
  }
  return { paper: [path(paper, { fill: look.paper ?? (look.boxes === "tray" ? TRAY : "#ffffff") })], printed };
}

