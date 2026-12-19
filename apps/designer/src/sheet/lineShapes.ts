/** How a line is drawn: its runs as strokes with round joins, and a bulb, ring, arrow or bar at each end of its first run. */
import type { LineEnd, LineLook } from "../document/design";
import type { Point } from "../geometry/names";
import { add, distance, scale, subtract } from "../geometry/shape";
import { dashes } from "./borderShapes";
import { path, type Shape } from "./shapes";
import { circlePath, closedPath, openPath, pixels } from "./units";

/** How far a bulb or a ring reaches from its stop, in cells, for a line of a width. */
export const bulbRadius = (width: number): number => 0.3 + 0.2 * width;

/** The way from one point toward another, one unit long, or none where they lie together. */
function toward(from: Point, to: Point): Point | null {
  const length = distance(from, to);
  return length < 1e-9 ? null : scale(subtract(to, from), 1 / length);
}

/**
 * The shapes of a line. Points are on the sheet, and `unit` is the size of a cell of the grid the line starts on. A run that
 * comes back to where it began is closed and has no ends. Only the first run has the line's ends: a branch ends plainly.
 */
export function lineShapes(look: LineLook, runs: readonly (readonly Point[])[], unit: number, ink: string): Shape[] {
  const width = look.width * unit;
  const radius = bulbRadius(look.width) * unit;
  const stroke = { fill: "none", stroke: ink, "stroke-width": pixels(width), "stroke-linecap": "round", "stroke-linejoin": "round" } as const;
  const shapes: Shape[] = [];
  runs.forEach((run, r) => {
    const closed = run.length > 2 && distance(run[0]!, run.at(-1)!) < 1e-9;
    const points = [...(closed ? run.slice(0, -1) : run)];
    const ends: [LineEnd, LineEnd] = r === 0 && !closed ? look.ends : ["none", "none"];
    // The line stops at the rim of a ring, so that the ring stays open.
    if (ends[0] === "ring") points[0] = inward(points[0]!, points[1]!, radius - width / 2);
    if (ends[1] === "ring") points[points.length - 1] = inward(points.at(-1)!, points.at(-2)!, radius - width / 2);
    const length = points.slice(1).reduce((sum, p, i) => sum + distance(points[i]!, p), closed ? distance(points.at(-1)!, points[0]!) : 0);
    shapes.push(path(closed ? closedPath(points) : openPath(points), { ...stroke, ...(look.dash === "solid" ? {} : dashes(look.dash, pixels(width), pixels(length))) }));
    ends.forEach((end, i) => {
      const [at, from] = i === 0 ? [run[0]!, run[1]!] : [run.at(-1)!, run.at(-2)!];
      shapes.push(...endShapes(end, at, from, width, radius, ink));
    });
  });
  return shapes;
}

/** A point moved toward another by a distance, but not past it. */
function inward(from: Point, to: Point, by: number): Point {
  const way = toward(from, to);
  return way ? add(from, scale(way, Math.min(by, distance(from, to)))) : from;
}

/** The stroke across the end of a line at a stop: the two arms of an arrow or a bar. Null for an end without one. */
export function strokeAtEnd(end: LineEnd, at: Point, from: Point, width: number, radius: number): Point[] | null {
  const way = toward(from, at);
  if (!way) return null;
  if (end === "arrow") {
    // Two arms back from the tip, 40 degrees off the line on either side.
    const arm = radius * 0.75 + width;
    const [cos, sin] = [Math.cos((140 * Math.PI) / 180), Math.sin((140 * Math.PI) / 180)];
    const turned = (s: number): Point => [way[0] * cos - way[1] * s, way[0] * s + way[1] * cos];
    const [left, right] = [turned(sin), turned(-sin)].map((one) => add(at, scale(one, arm))) as [Point, Point];
    return [left, at, right];
  }
  if (end === "bar") {
    const across = scale([-way[1], way[0]], radius * 0.8);
    return [add(at, across), subtract(at, across)];
  }
  return null;
}

/** The end of a line at a stop, which it reaches from a point. */
function endShapes(end: LineEnd, at: Point, from: Point, width: number, radius: number, ink: string): Shape[] {
  const solid = { fill: "none", stroke: ink, "stroke-width": pixels(width) };
  if (end === "bulb") return [path(circlePath(at, radius), { fill: ink })];
  if (end === "ring") return [path(circlePath(at, radius - width / 2), solid)];
  const across = strokeAtEnd(end, at, from, width, radius);
  return across ? [path(openPath(across), { ...solid, "stroke-linecap": "round", "stroke-linejoin": "round" })] : [];
}
