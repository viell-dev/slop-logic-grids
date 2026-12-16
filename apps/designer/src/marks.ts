/**
 * Notches on edges and straight lines between two points. Positions are in cell units, as in `strokes.ts`.
 */

import type { Point } from "./canvasView";
import { type Border, type DrawingLine, MAX_LABEL_OFFSET } from "./document";
import { sameColour } from "./strokes";

/** How finely a freely placed end of a line is kept: to a thousandth of a cell. */
const PRECISION = 1000;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/**
 * The key of the edge nearest the point, whether or not that edge can carry a mark. A point as near to a horizontal
 * edge as to a vertical one, such as the centre of a cell, takes the horizontal one.
 */
export function notchKey(point: Point): string {
  const line = { x: Math.round(point.x), y: Math.round(point.y) };
  return Math.abs(point.x - line.x) < Math.abs(point.y - line.y)
    ? `v,${line.x},${Math.floor(point.y)}`
    : `h,${Math.floor(point.x)},${line.y}`;
}

/**
 * The borders after stamping the style on an edge. Stamping the notch and colour the edge already has clears the
 * edge, whatever the width; anything else there is replaced.
 */
export function stampNotch(borders: Record<string, Border>, key: string, style: Border): Record<string, Border> {
  const { [key]: held, ...rest } = borders;
  if (matchesNotch(held, style)) return rest;
  return { ...borders, [key]: { ...style } };
}

export function matchesNotch(held: Border | undefined, style: Border): boolean {
  return held !== undefined && held.notch === style.notch && sameColour(held.color, style.color);
}

/**
 * A drag across edge midpoints paints the notches the pointer passes over, even across a row of parallel
 * edges. Follow the individual targets rather than snapping a path to the grid lines on either side of the row.
 * As with a fill, returning to the previous target takes the latest one off the stroke.
 */
export function sweepNotches(
  borders: Record<string, Border>,
  style: Border,
  start: Point,
  target: (point: Point) => string | null,
) {
  let erase: boolean | undefined;
  const path: string[] = [];
  function visit(point: Point): void {
    const key = target(point);
    if (!key || path.at(-1) === key) return;
    erase ??= matchesNotch(borders[key], style);
    if (path.at(-2) === key) {
      const last = path.pop();
      if (last) delete borders[last];
      return;
    }
    path.push(key);
    if (erase) delete borders[key];
    else borders[key] = { ...style };
  }
  visit(start);
  let last = start;
  return {
    get traced() {
      return erase !== undefined;
    },
    move(point: Point): void {
      const dx = point.x - last.x;
      const dy = point.y - last.y;
      // Sample fast sweeps between events. Bound the work even at the smallest Fit scale.
      const steps = Math.ceil(Math.min(MAX_LABEL_OFFSET * 2 + 2, Math.max(Math.abs(dx), Math.abs(dy))) * 10);
      for (let i = 1; i <= steps; i++) {
        visit({ x: last.x + dx * (i / steps), y: last.y + dy * (i / steps) });
      }
      last = point;
    },
  };
}

/** Where a line's end goes: the centre of the cell under the point, or with `free` the point itself. */
export function linePoint(point: Point, free: boolean): Point {
  const place = (value: number): number => {
    if (!free) return clamp(Math.floor(value), -MAX_LABEL_OFFSET, MAX_LABEL_OFFSET - 1) + 0.5;
    // Adding zero turns a negative zero into a plain one.
    return clamp(Math.round(value * PRECISION) / PRECISION, -MAX_LABEL_OFFSET, MAX_LABEL_OFFSET) + 0;
  };
  return { x: place(point.x), y: place(point.y) };
}

/** Whether two lines join the same two points, in either direction. */
function sameEnds(a: DrawingLine, b: DrawingLine): boolean {
  return (
    (a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2) ||
    (a.x1 === b.x2 && a.y1 === b.y2 && a.x2 === b.x1 && a.y2 === b.y1)
  );
}

/**
 * The lines after drawing one more. Drawing over a line of the same colour removes it, whatever the widths; over one
 * of another colour, the new line takes its place in the stacking order. A line without length changes nothing and
 * returns the same list.
 */
export function drawLine(lines: DrawingLine[], line: DrawingLine): DrawingLine[] {
  if (line.x1 === line.x2 && line.y1 === line.y2) return lines;
  const index = lines.findIndex((held) => sameEnds(held, line));
  const held = lines[index];
  if (held === undefined) return [...lines, { ...line }];
  return sameColour(held.color, line.color) ? lines.toSpliced(index, 1) : lines.with(index, { ...line });
}
