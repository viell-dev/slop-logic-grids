import type { FillMark, Ink, Paint } from "../document/design";
import type { Point } from "../geometry/names";
import { depths, sliceOutline, slicesFrom } from "../geometry/shape";
import { inkOn } from "./contrast";
import { SHEET } from "../document/inks";
import { path, type Shape } from "./shapes";
import { circlePath, closedPath, openPath, pixels } from "./units";

/** How far apart the lines and dots of a pattern lie, in units of the grid, and how heavy they are. */
const PITCH = 0.125;
const HATCH = 0.035;
const DOT = 0.032;
/** How wide the stroke of its own colour is that a plain paint has around it, in pixels of the sheet. */
export const EDGE = 1.2;

/**
 * Paint on a run of slices of a cell, or on all of it. The outline is the whole cell's, on the sheet. Patterns are laid
 * over the sheet and not over the cell, so they go on from one cell to the next. They grow with the grid's unit, as its
 * lines do, so that a cell holds as much of a pattern at any size.
 */
export function paintShapes(paint: Paint, cell: readonly Point[], run: readonly number[], from = 0, unit = 1): Shape[] {
  const count = 2 * cell.length;
  if (typeof paint === "string") return [solid(paint, sliceOutline(cell, run[0]!, run.at(-1)!))];
  if ("split" in paint) {
    const first = new Set(slicesFrom(from, (from + cell.length - 1) % count, count));
    return paint.split.flatMap((ink, i) =>
      runsWithin(run, count, (slice) => first.has(slice) === (i === 0)).map((part) =>
        solid(ink, sliceOutline(cell, part[0]!, part.at(-1)!))));
  }
  const outline = sliceOutline(cell, run[0]!, run.at(-1)!);
  const ink = plain(paint.ink);
  const tint = path(closedPath(outline), { fill: ink, "fill-opacity": 0.14 });
  // A run of slices may be hollow. Each slice on its own is not.
  const parts = run.length === count ? [cell] : run.map((slice) => sliceOutline(cell, slice, slice));
  if (paint.pattern === "dots") return [tint, path(parts.map((part) => dots(part, unit)).join(""), { fill: ink })];
  const slopes = paint.pattern === "cross" ? [1, -1] as const : [1] as const;
  const lines = parts.flatMap((part) => slopes.map((slope) => hatch(part, slope, unit))).join("");
  return [tint, path(lines, { stroke: ink, "stroke-width": pixels(HATCH * unit), fill: "none" })];
}

/** The colour that a fill shows on one slice. Between the lines of a pattern that is nearly nothing. */
export function inkAt({ look: { paint }, from = 0 }: FillMark, slice: number, count: number): Ink {
  if (typeof paint === "string") return plain(paint);
  if ("pattern" in paint) return `${plain(paint.ink).slice(0, 7)}24` as Ink;
  return plain(paint.split[(slice - from + count) % count < count / 2 ? 0 : 1]);
}

const plain = (ink: Ink): Ink => (ink === "auto" ? inkOn(SHEET) : ink);

function solid(ink: Ink, outline: readonly Point[]): Shape {
  const fill = plain(ink);
  // Two cells side by side show a hair of what is under them at some zooms. A hair of the same colour covers it, but
  // would show twice where the colour is see-through.
  const edge: Shape["attributes"] = fill.length === 7 ? { stroke: fill, "stroke-width": EDGE, "stroke-linejoin": "round" } : {};
  return path(closedPath(outline), { fill, ...edge });
}

/** The stretches of a run whose slices all belong. A cell has `count` slices. */
function runsWithin(run: readonly number[], count: number, belongs: (slice: number) => boolean): number[][] {
  const parts: number[][] = [];
  run.forEach((slice, i) => {
    if (!belongs(slice)) return;
    if (i > 0 && belongs(run[i - 1]!)) parts.at(-1)!.push(slice);
    else parts.push([slice]);
  });
  // A whole cell begins and ends in the same place, so its first and last stretch are one.
  const [first, last] = [parts[0], parts.at(-1)];
  const closed = run.length > 1 && first !== last && first && last && first[0] === run[0] && last.at(-1) === run.at(-1);
  if (!closed || (run.at(-1)! + 1) % count !== run[0]) return parts;
  return [[...last, ...first], ...parts.slice(1, -1)];
}

/** Slanted lines clipped to a convex outline. */
function hatch(outline: readonly Point[], slope: 1 | -1, unit: number): string {
  const level = ([x, y]: Point) => y + slope * x;
  const levels = outline.map(level);
  const pitch = PITCH * 1.5 * unit;
  let d = "";
  for (let n = Math.ceil(Math.min(...levels) / pitch); n * pitch < Math.max(...levels); n++) {
    const at = n * pitch;
    const ends = outline.flatMap((a, i): Point[] => {
      const b = outline[(i + 1) % outline.length]!;
      const [from, to] = [level(a) - at, level(b) - at];
      if (from < 0 === to < 0) return [];
      const t = from / (from - to);
      return [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]];
    });
    if (ends.length === 2) d += openPath(ends);
  }
  return d;
}

function dots(outline: readonly Point[], unit: number): string {
  const [xs, ys] = [outline.map((p) => p[0]), outline.map((p) => p[1])];
  const pitch = PITCH * unit;
  let d = "";
  for (let row = Math.ceil(Math.min(...ys) / pitch - 0.5); (row + 0.5) * pitch < Math.max(...ys); row++) {
    for (let column = Math.ceil(Math.min(...xs) / pitch - 0.5); (column + 0.5) * pitch < Math.max(...xs); column++) {
      const p: Point = [(column + 0.5) * pitch, (row + 0.5) * pitch];
      if (Math.min(...depths(outline, p)) >= 0) d += circlePath(p, DOT * unit);
    }
  }
  return d;
}
