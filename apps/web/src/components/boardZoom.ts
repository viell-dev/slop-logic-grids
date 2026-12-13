/**
 * Arithmetic for the zoomable board canvas: when a board gets one, the zoom levels its buttons step
 * through, and the scroll positions that keep a point steady while zooming or bring a target into
 * view. Sizes are CSS pixels unless they say otherwise; a scale is CSS pixels per board unit.
 */

/** A board gets a canvas once either side passes the 8 cells that every older file is limited to. */
export const CANVAS_FROM = 9;

/** Whether an interactive board needs the canvas. Finished answers and comparisons only shrink. */
export function wantsCanvas(width: number, height: number, interactive: boolean): boolean {
  return interactive && Math.max(width, height) >= CANVAS_FROM;
}

/** Multiples of the fitted size that the zoom buttons step through, up to the largest cell. */
const STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12, 16] as const;

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Scroll {
  left: number;
  top: number;
}

/** What the zoom strip shows: the zoom as a share of the fitted size, its limits, and panning. */
export interface CanvasState {
  percent: number;
  atFit: boolean;
  atMax: boolean;
  panning: boolean;
}

/** The scale that shows the whole board in the room it has, never above the largest cell. */
export function fitScale(view: Size, room: Size, maxScale: number): number {
  if (view.width <= 0 || view.height <= 0) return maxScale;
  const fit = Math.min(room.width / view.width, room.height / view.height, maxScale);
  return Number.isFinite(fit) && fit > 0 ? fit : maxScale;
}

/** A fitted board this close to the largest cell has nothing worth zooming. */
const NEAR_MAX = 0.85;

/**
 * The scales the zoom buttons offer, from the fitted board up to exactly the largest cell. A board
 * that already fits close to the largest cell has the one level. A multiple close below the largest
 * cell gives way to it rather than leaving a sliver of a step.
 */
export function zoomLevels(fit: number, max: number): number[] {
  if (fit >= max * NEAR_MAX) return [fit];
  const levels = STEPS.map((step) => fit * step).filter((level) => level < max * 0.999);
  if (levels.length > 1 && levels.at(-1)! >= max * NEAR_MAX) levels.pop();
  levels.push(max);
  return levels;
}

/** The next level up or down from a scale, which need not be one of the levels after a pinch. */
export function stepZoom(levels: readonly number[], scale: number, direction: 1 | -1): number {
  if (direction > 0) return levels.find((level) => level > scale * 1.01) ?? levels.at(-1)!;
  return levels.findLast((level) => level < scale * 0.99) ?? levels[0]!;
}

export function clampScale(levels: readonly number[], scale: number): number {
  return Math.min(Math.max(scale, levels[0]!), levels.at(-1)!);
}

/** The zoom shown to people, as a share of the fitted size. */
export function zoomPercent(fit: number, scale: number): number {
  return Math.round((scale / fit) * 100);
}

export interface Point {
  x: number;
  y: number;
}

/**
 * The scroll position that puts the board point that was at `before` at `after` once the scale
 * changes from `from` to `to`. Both points are measured from the viewport's corner, which may move
 * as the viewport grows, and differ when two fingers also move the board.
 */
export function anchoredScroll(scroll: Scroll, before: Point, after: Point, from: number, to: number): Scroll {
  const axis = (start: number, was: number, now: number): number => Math.max(0, ((start + was) / from) * to - now);
  return { left: axis(scroll.left, before.x, after.x), top: axis(scroll.top, before.y, after.y) };
}

/**
 * The smallest scroll that shows a target with `margin` around it, given as a rectangle in the
 * scrolled content's pixels. A target too large for the viewport shows its start.
 */
export function revealScroll(scroll: Scroll, client: Size, target: Rect, margin: number): Scroll {
  const axis = (start: number, extent: number, from: number, length: number): number => {
    const room = Math.max(0, extent - 2 * margin);
    if (length > room) return Math.max(0, from - margin);
    if (from - margin < start) return Math.max(0, from - margin);
    if (from + length + margin > start + extent) return from + length + margin - extent;
    return start;
  };
  return {
    left: axis(scroll.left, client.width, target.x, target.width),
    top: axis(scroll.top, client.height, target.y, target.height),
  };
}
