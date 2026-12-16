import type { Drawing, DrawingLine, Label, Layout } from "./document";
import type { Point, Rect } from "./canvasView";
import { gridBounds } from "./grid";
import type { Spacing } from "./spacing";
import { cornerPoint, freePoint, snapPoint } from "./canvasLabels";

export type Seam = { axis: "x" | "y"; index: number };

export function nearestSeam({ x, y }: Point): Seam {
  const axis = Math.abs(x - Math.round(x)) < Math.abs(y - Math.round(y)) ? "x" : "y";
  return { axis, index: Math.round(axis === "x" ? x : y) };
}

/** A small clue can sit at one of four inset corners or midway along one of the four sides. */
export function cluePoint(point: Point): Point {
  const corner = cornerPoint(point);
  const x = Math.floor(point.x) + 0.5;
  const y = Math.floor(point.y) + 0.5;
  if (Math.abs(point.x - x) < 0.16 && Math.abs(point.y - y) > 0.2) return freePoint({ x, y: corner.y });
  if (Math.abs(point.y - y) < 0.16 && Math.abs(point.x - x) > 0.2) return freePoint({ x: corner.x, y });
  return corner;
}

/** The upper and lower triangles have distinct anchors even close to the divider. */
export function textPoint(point: Point, drawing: Drawing, corners: boolean, clue: boolean): Point & Pick<Label, "placement"> {
  if (clue) return { ...cluePoint(point), placement: "clue" };
  if (corners) return cornerPoint(point);
  const x = Math.floor(point.x);
  const y = Math.floor(point.y);
  const split = drawing.diagonals[`${x},${y}`];
  // A narrow strip along the perimeter keeps the edge and vertex targets available.
  const edgeDistance = Math.min(point.x - x, point.y - y, 1 + x - point.x, 1 + y - point.y);
  if (!split || edgeDistance < 0.08) return snapPoint(point);
  const falling = split.direction === "\\";
  const upper = point.y - y < (falling ? point.x - x : 1 - (point.x - x));
  return { x: x + (upper === falling ? 0.75 : 0.25), y: y + (upper ? 0.25 : 0.75), placement: "split" };
}

export function project(point: Point, axes: Spacing): Point {
  return { x: axes.x.at(point.x), y: axes.y.at(point.y) };
}

/** Hit test the stroke as displayed. A line stays erasable after zooming, spacing or reopening. */
export function lineAt(point: Point, lines: DrawingLine[], axes: Spacing, scale: number): number {
  let best = -1;
  let closest = Infinity;
  for (const [index, line] of lines.entries()) {
    const x = axes.x.at(line.x1);
    const y = axes.y.at(line.y1);
    const dx = axes.x.at(line.x2) - x;
    const dy = axes.y.at(line.y2) - y;
    const along = ((point.x - x) * dx + (point.y - y) * dy) / (dx * dx + dy * dy);
    const t = Math.min(1, Math.max(0, along));
    const distance = Math.hypot(point.x - x - t * dx, point.y - y - t * dy);
    if (distance <= closest && distance <= line.width / 2 + 3 / scale) {
      closest = distance;
      best = index;
    }
  }
  return best;
}

/** Store a quadrant, not the width of the font that happened to be used on this computer.
 * Clues extend inward from a corner and can cover the inset outline without shifting the cell.
 */
export function labelCenter(label: Pick<Label, "x" | "y" | "placement">, width: number, height: number, axes: Spacing, gap: number): Point {
  if (!label.placement || Number.isInteger(label.x) || Number.isInteger(label.y)) return project(label, axes);
  const x = Math.floor(label.x);
  const y = Math.floor(label.y);
  const inset = gap / 2;
  const offset = (coordinate: number, extent: number) => {
    const f = coordinate - Math.floor(coordinate);
    if (f !== 0.25 && f !== 0.75) return f;
    const distance = label.placement === "clue"
      ? Math.min(0.5, inset + 0.065 + extent / 2)
      : 0.25 + inset / 2;
    return f < 0.5 ? distance : 1 - distance;
  };
  return {
    x: axes.x.start(x) + offset(label.x, width),
    y: axes.y.start(y) + offset(label.y, height),
  };
}

/** Fit all visible layers, including artwork in the margins that has no printed grid under it. */
export function sheetBounds(cols: number, rows: number, layout: Layout, drawing: Drawing, axes: Spacing): Rect {
  const grid = gridBounds(cols, rows, layout);
  let left = axes.x.start(grid.x);
  let top = axes.y.start(grid.y);
  let right = axes.x.end(grid.x + grid.width - 1);
  let bottom = axes.y.end(grid.y + grid.height - 1);
  function include(x: number, y: number, radius = 0): void {
    left = Math.min(left, x - radius);
    right = Math.max(right, x + radius);
    top = Math.min(top, y - radius);
    bottom = Math.max(bottom, y + radius);
  }
  function includeFace(key: string): void {
    const [x, y] = key.split(",").map(Number) as [number, number];
    include(axes.x.start(x), axes.y.start(y));
    include(axes.x.end(x), axes.y.end(y));
  }
  for (const key of Object.keys(drawing.fills)) includeFace(key);
  for (const key of Object.keys(drawing.diagonals)) includeFace(key);
  for (const region of drawing.regions) region.cells.forEach(includeFace);
  for (const [key, border] of Object.entries(drawing.borders)) {
    const [axis, col, row] = key.split(",");
    const x = Number(col);
    const y = Number(row);
    const radius = border.width / 2 + (border.notch ? 0.2 : 0);
    include(axes.x.at(x), axes.y.at(y), radius);
    include(axes.x.at(x + Number(axis === "h")), axes.y.at(y + Number(axis === "v")), radius);
  }
  for (const line of drawing.lines ?? []) {
    include(axes.x.at(line.x1), axes.y.at(line.y1), line.width / 2);
    include(axes.x.at(line.x2), axes.y.at(line.y2), line.width / 2);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
