import type { Ink, Paint } from "../document/design";
import type { Point } from "../geometry/names";
import { depths, sliceOutline, slicesFrom } from "../geometry/shape";
import { inkOn } from "./contrast";
import { SHEET } from "../document/inks";
import { path, type Shape } from "./shapes";
import { circlePath, closedPath, openPath, pixels } from "./units";

/** How far apart the lines and dots of a pattern lie, in sheet units, and how heavy they are. */
const PITCH = 0.125;
const HATCH = 0.035;
const DOT = 0.032;

/**
 * Paint on a run of slices of a cell, or on all of it. The outline is the whole cell's, on the sheet. Patterns are laid
 * over the sheet and not over the cell, so they go on from one cell to the next.
 */
export function paintShapes(paint: Paint, cell: readonly Point[], run: readonly number[], from = 0): Shape[] {
  const count = 2 * cell.length;
  if (typeof paint === "string") return [solid(paint, sliceOutline(cell, run[0]!, run.at(-1)!))];
  if ("split" in paint) {
    const first = new Set(slicesFrom(from, (from + cell.length - 1) % count, count));
    return paint.split.flatMap((ink, i) =>
      runsWithin(run, (slice) => first.has(slice) === (i === 0)).map((part) =>
        solid(ink, sliceOutline(cell, part[0]!, part.at(-1)!))));
  }
  const outline = sliceOutline(cell, run[0]!, run.at(-1)!);
  const ink = plain(paint.ink);
  const tint = path(closedPath(outline), { fill: ink, "fill-opacity": 0.14 });
  // A run of slices may be hollow. Each slice on its own is not.
  const parts = run.length === count ? [cell] : run.map((slice) => sliceOutline(cell, slice, slice));
  if (paint.pattern === "dots") return [tint, path(parts.map(dots).join(""), { fill: ink })];
  const slopes = paint.pattern === "cross" ? [1, -1] as const : [1] as const;
  const lines = parts.flatMap((part) => slopes.map((slope) => hatch(part, slope))).join("");
  return [tint, path(lines, { stroke: ink, "stroke-width": pixels(HATCH), fill: "none" })];
}

const plain = (ink: Ink): Ink => (ink === "auto" ? inkOn(SHEET) : ink);

function solid(ink: Ink, outline: readonly Point[]): Shape {
  const fill = plain(ink);
  // Two cells side by side show a hair of what is under them at some zooms. A hair of the same colour covers it, but
  // would show twice where the colour is see-through.
  const edge: Shape["attributes"] = fill.length === 7 ? { stroke: fill, "stroke-width": 1.2, "stroke-linejoin": "round" } : {};
  return path(closedPath(outline), { fill, ...edge });
}

/** The stretches of a run whose slices all belong. */
function runsWithin(run: readonly number[], belongs: (slice: number) => boolean): number[][] {
  const parts: number[][] = [];
  run.forEach((slice, i) => {
    if (!belongs(slice)) return;
    if (i > 0 && belongs(run[i - 1]!)) parts.at(-1)!.push(slice);
    else parts.push([slice]);
  });
  // A whole cell begins and ends in the same place, so its first and last stretch are one.
  const [first, last] = [parts[0], parts.at(-1)];
  const closed = run.length > 1 && first !== last && first && last && first[0] === run[0] && last.at(-1) === run.at(-1);
  if (!closed || (run.at(-1)! + 1) % run.length !== run[0]) return parts;
  return [[...last, ...first], ...parts.slice(1, -1)];
}

/** Slanted lines clipped to a convex outline. */
function hatch(outline: readonly Point[], slope: 1 | -1): string {
  const level = ([x, y]: Point) => y + slope * x;
  const levels = outline.map(level);
  let d = "";
  for (let n = Math.ceil(Math.min(...levels) / PITCH / 1.5); n * PITCH * 1.5 < Math.max(...levels); n++) {
    const at = n * PITCH * 1.5;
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

function dots(outline: readonly Point[]): string {
  const [xs, ys] = [outline.map((p) => p[0]), outline.map((p) => p[1])];
  let d = "";
  for (let row = Math.ceil(Math.min(...ys) / PITCH - 0.5); (row + 0.5) * PITCH < Math.max(...ys); row++) {
    for (let column = Math.ceil(Math.min(...xs) / PITCH - 0.5); (column + 0.5) * PITCH < Math.max(...xs); column++) {
      const p: Point = [(column + 0.5) * PITCH, (row + 0.5) * PITCH];
      if (Math.min(...depths(outline, p)) >= 0) d += circlePath(p, DOT);
    }
  }
  return d;
}
