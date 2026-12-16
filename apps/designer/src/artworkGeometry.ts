/** Shared pixel geometry for rendering, pointer previews and selection hit testing. */
import type { Point } from "./canvasView";
import type { Border, Edge, Diagonal } from "./document";
import type { Spacing } from "./spacing";

export function faceBox(cell: Point, axes: Spacing, scale: number, gap: number) {
  const inset = gap / 2;
  return {
    left: Math.round((axes.x.start(cell.x) + inset) * scale),
    top: Math.round((axes.y.start(cell.y) + inset) * scale),
    right: Math.round((axes.x.end(cell.x) - inset) * scale),
    bottom: Math.round((axes.y.end(cell.y) - inset) * scale),
  };
}

export function splitEnds(box: ReturnType<typeof faceBox>, direction: Diagonal["direction"]): [Point, Point] {
  const rising = direction === "/";
  return [
    { x: box.left + 0.5, y: (rising ? box.bottom : box.top) + 0.5 },
    { x: box.right + 0.5, y: (rising ? box.top : box.bottom) + 0.5 },
  ];
}

/** The chevron replaces the middle third. Its tip lies half that distance from the edge. */
export function borderGeometry(edge: Edge, border: Border, axes: Spacing, scale: number) {
  const width = Math.max(1, Math.round(border.width * scale));
  const nudge = width % 2 === 1 ? 0.5 : 0;
  const horizontal = edge.y1 === edge.y2;
  const [along, across] = horizontal ? [axes.x, axes.y] : [axes.y, axes.x];
  const index = horizontal ? edge.x1 : edge.y1;
  const from = Math.round(along.start(index) * scale);
  const to = Math.round(along.end(index) * scale);
  const line = Math.round(across.at(horizontal ? edge.y1 : edge.x1) * scale);
  const point = (s: number, t: number): Point =>
    horizontal ? { x: s + nudge, y: t + nudge } : { x: t + nudge, y: s + nudge };
  const third = (to - from) / 3;
  const middle = (from + to) / 2;
  const tip = line + (border.notch === "positive" ? third / 2 : -third / 2);
  const start = point(from, line);
  const end = point(to, line);
  const stroke = border.notch
    ? [start, point(from + third, line), point(middle, tip), point(to - third, line), end]
    : [start, end];
  return { start, end, stroke, width, midpoint: point(middle, line) };
}

export function strokePath(points: readonly Point[]): string {
  return points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`).join("");
}
