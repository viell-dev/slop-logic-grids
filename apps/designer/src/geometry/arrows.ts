import type { Lattice } from "./lattice";
import type { Cell, Place, Point } from "./names";
import { around, centreOf, dot, scale, subtract } from "./shape";

export type Arrow = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
const WAYS: Record<Arrow, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
export const isArrow = (key: string): key is Arrow => Object.hasOwn(WAYS, key);
export const wayOf = (arrow: Arrow): Point => WAYS[arrow];

/** The slanted way that two arrows make together, or null when they are no such pair. */
export function slantOf(arrows: Iterable<Arrow>): Point | null {
  const [a, b, more] = [...arrows].map(wayOf);
  return a && b && !more && dot(a, b) === 0 ? scale([a[0] + b[0], a[1] + b[1]], Math.SQRT1_2) : null;
}

/** Where the keyboard's cursor is and how it got there. */
export interface Standing { place: Place; before?: Place; way?: Point }

/** One step of the cursor. The opposite way always leads back to where it has just been. */
export function stepped(from: Standing, way: Point, next: (place: Place, way: Point) => Place | null): Standing | null {
  const back = from.way && dot(from.way, way) < 1e-9 - 1 ? from.before : undefined;
  const place = back ?? next(from.place, way);
  return place === null ? null : { place, before: from.place, way };
}

/** How nearly a place has to lie in a slanted way. A single arrow takes whatever lies more that way than not. */
export const SLANTED = 0.8;

/** The place that lies most nearly in a direction. Of two that lie equally so, the one that was given first. */
export function towards(from: Point, way: Point, places: Iterable<readonly [Place, Point]>): Place | null {
  let best: Place | null = null;
  let most = way[0] && way[1] ? SLANTED : 1e-9;
  for (const [place, at] of places) {
    const [x, y] = subtract(at, from);
    const nearly = dot([x, y], way) / Math.hypot(x, y);
    if (nearly > most + 1e-9) [best, most] = [place, nearly];
  }
  return best;
}

/** The nearest place that lies more or less in a direction. */
export function nearestTowards(from: Point, way: Point, places: Iterable<readonly [Place, Point]>): Place | null {
  let best: Place | null = null;
  let least = Infinity;
  for (const [place, at] of places) {
    const ahead = subtract(at, from);
    const away = Math.hypot(...ahead);
    if (dot(ahead, way) > 0.7 * away && away < least - 1e-9) [best, least] = [place, away];
  }
  return best;
}

/** The next cell that way: along a line of cells where one runs that way, otherwise one that touches this one. */
export function cellTowards(lattice: Lattice, cell: Cell, way: Point): Cell | null {
  for (const axis of lattice.axes) {
    const along = dot(lattice.heading(axis), way);
    if (Math.abs(along) > 1 - 1e-9) return lattice.step(cell, axis, along > 0 ? 1 : -1)?.cell ?? null;
  }
  const touching = around(lattice, cell).filter((other) => other !== cell).sort();
  return towards(centreOf(lattice, cell), way, touching.map((other) => [other, centreOf(lattice, other)] as const));
}

/** Which way something lies from a middle, clockwise. */
export const WHEREABOUTS = ["right", "lower right", "bottom", "lower left", "left", "upper left", "top", "upper right"] as const;
export type Whereabouts = typeof WHEREABOUTS[number];
export function wayWords([x, y]: Point): Whereabouts {
  const eighth = Math.round(Math.atan2(y, x) / (Math.PI / 4));
  return WHEREABOUTS[(eighth + 8) % 8]!;
}
