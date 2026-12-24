/** How a line is drawn: its runs as strokes with round joins, and a bulb, ring, arrow or bar at each end of its first run. */
import type { LineEnd, LineLook } from "../document/design";
import { covers } from "../document/lines";
import type { Point } from "../geometry/names";
import { add, cross, distance, dot, scale, subtract } from "../geometry/shape";
import { dashes } from "./borderShapes";
import { path, type Shape } from "./shapes";
import { circlePath, closedPath, openPath, pixels } from "./units";

/** How far a bulb reaches from its stop, in cells, for a line of a width. An arrow and a bar go by it too. */
const bulbRadius = (width: number): number => 0.3 + 0.2 * width;
/** How far a ring reaches from its stop at least, as a part of the widest circle in a cell, so that a number has room in it. */
const RING = 0.8;

/** A bulb or a ring at an end of a line: the stops that it covers, from the end on, and how far it reaches from them. */
export interface Cover { end: "bulb" | "ring"; stops: Point[]; radius: number }
/** A line as it lies on the sheet. */
export interface LaidLine {
  /** Its runs from stop to stop, which is where it can be taken hold of. */
  runs: Point[][];
  /** Its runs as they are drawn, without what lies under a bulb or a ring. */
  drawn: Point[][];
  covers: Cover[];
  /** The arms of an arrow, or a bar, at an end of another shape. */
  across: Point[][];
  /** The width of its strokes on the sheet. */
  width: number;
}
/** The cells that a line goes by: how large one is on the sheet, and the radius of the widest circle in it there. */
export interface CellSize { unit: number; inner: number }

/** The way from one point toward another, one unit long, or none where they lie together. */
function toward(from: Point, to: Point): Point | null {
  const length = distance(from, to);
  return length < 1e-9 ? null : scale(subtract(to, from), 1 / length);
}

/** Whether a run comes back to where it began. Such a line is closed and has no ends. */
const isRound = (run: readonly Point[]): boolean => run.length > 2 && distance(run[0]!, run.at(-1)!) < 1e-9;

/**
 * Lays out a line whose points are on the sheet. Only its first run has the line's ends: a branch ends plainly. A bulb and
 * a ring cover one stop, unless `over` says more.
 */
export function layLine({ look, over = 1 }: { look: LineLook; over?: number }, runs: Point[][], { unit, inner }: CellSize): LaidLine {
  const width = look.width * unit;
  const [first, ...branches] = runs as [Point[], ...Point[][]];
  if (isRound(first)) return { runs, drawn: runs, covers: [], across: [], width };
  // The first end takes its stops first. A line that has just begun is shorter than what its ends would cover.
  const start = covers(look.ends[0]) ? Math.min(over, first.length) : 0;
  const covered = [start, covers(look.ends[1]) ? Math.min(over, first.length - start) : 0] as const;
  const bulb = bulbRadius(look.width) * unit;
  const ring = Math.max(bulb, RING * inner);
  const ends: Cover[] = [];
  const across: Point[][] = [];
  // Both ends are seen from the end inward, so the run turns round between them.
  let between = first;
  look.ends.forEach((end, i) => {
    const run = i === 0 ? first : first.toReversed();
    if (covers(end) && covered[i]) {
      const cover = { end, stops: run.slice(0, covered[i]), radius: end === "ring" ? ring : bulb };
      ends.push(cover);
      between = between.slice(covered[i] - 1);
      // The line stops at the rim of a ring, so that the ring stays open.
      if (end === "ring" && between.length > 1) between = [atRim(cover, between[1]!, width), ...between.slice(1)];
    } else if (covered[1 - i]! < run.length) {
      const stroke = strokeAtEnd(end, run[0]!, run[1]!, width, bulb);
      if (stroke) across.push(stroke);
    }
    between = between.toReversed();
  });
  return { runs, drawn: [...(between.length > 1 ? [between] : []), ...branches], covers: ends, across, width };
}

/** Where a line leaves a ring toward the next stop: at the middle of the ring's own line, and never past that stop. */
function atRim({ stops, radius }: Cover, next: Point, width: number): Point {
  const last = stops.at(-1)!;
  const way = toward(last, next);
  const back = stops.length > 1 ? toward(last, stops.at(-2)!) : null;
  if (!way) return last;
  // A line that turns back beside the stops under the ring leaves through its long side.
  const slant = back ? Math.max(0, dot(way, back)) : 0;
  const out = (radius - width / 2) / Math.sqrt(Math.max(1e-6, 1 - slant * slant));
  return add(last, scale(way, Math.min(out, distance(last, next))));
}

/** The shapes of a line. */
export function lineShapes({ drawn, covers: ends, across, width }: LaidLine, dash: LineLook["dash"], ink: string): Shape[] {
  const thin = { fill: "none", stroke: ink, "stroke-width": pixels(width) } as const;
  const round = { "stroke-linecap": "round", "stroke-linejoin": "round" } as const;
  return [
    ...drawn.map((run) => {
      const length = run.slice(1).reduce((sum, p, i) => sum + distance(run[i]!, p), 0);
      const d = isRound(run) ? closedPath(run.slice(0, -1)) : openPath(run);
      return path(d, { ...thin, ...round, ...(dash === "solid" ? {} : dashes(dash, pixels(width), pixels(length))) });
    }),
    ...ends.map(({ end, stops, radius }) => {
      if (end === "ring") return path(rimOf(stops, radius - width / 2), thin);
      return stops.length > 1
        ? path(openPath(stops), { ...round, fill: "none", stroke: ink, "stroke-width": pixels(2 * radius) })
        : path(circlePath(stops[0]!, radius), { fill: ink });
    }),
    ...across.map((stroke) => path(openPath(stroke), { ...thin, ...round })),
  ];
}

/** The closed path at a distance around some stops, one after the other: a circle, or a pill that may turn. */
function rimOf(stops: readonly Point[], radius: number): string {
  if (stops.length < 2) return circlePath(stops[0]!, radius);
  // There on one side and back on the other, always with the path to the left of the way, as it is seen on the sheet.
  const way = [...stops, ...stops.slice(0, -1).toReversed()];
  const beside = (from: Point, to: Point): Point => {
    const [x, y] = toward(from, to) ?? [0, 0];
    return [y * radius, -x * radius];
  };
  const point = (p: Point) => openPath([p]).slice(1);
  let d = openPath([add(way[0]!, beside(way[0]!, way[1]!))]);
  for (let i = 1; i < way.length; i++) {
    const at = way[i]!;
    const [before, after] = [beside(way[i - 1]!, at), beside(at, way[i + 1] ?? way[1]!)];
    const bend = cross(before, after) / radius ** 2;
    const along = dot(before, after) / radius ** 2;
    // Round the outside of a bend and round both ends it is an arc. Inside of a bend the two sides meet in a corner.
    if (bend > 1e-6 || along < -1 + 1e-6) d += `L${point(add(at, before))}A${pixels(radius)} ${pixels(radius)} 0 0 1 ${point(add(at, after))}`;
    else d += `L${point(add(at, scale(add(before, after), 1 / (1 + along))))}`;
  }
  return `${d}Z`;
}

/** The stroke across the end of a line at a stop: the two arms of an arrow or a bar. Null for an end without one. */
function strokeAtEnd(end: LineEnd, at: Point, from: Point, width: number, radius: number): Point[] | null {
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
