/**
 * Arithmetic for the drawing canvas viewport. The drawing is measured in cell units from the grid's top-left corner;
 * a view places it on screen with a scale in CSS pixels per cell and the pixel position of that corner within the
 * canvas. Nothing here touches the DOM.
 */

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type View = { scale: number; x: number; y: number };

/** Paper kept clear around the grid for clues written outside it, in cells. */
export const MARGIN = 1.5;
/**
 * Paper kept clear around text that stretches the paper, in cells. Small enough that a clue of the usual size on the
 * second half-cell step outside the grid still fits the margin and leaves the paper alone.
 */
export const PAPER_PAD = 0.15;
/** Pasteboard kept visible around a fitted paper, in pixels. */
export const GUTTER = 32;
/** The smallest scale a fit settles on when the canvas has almost no room. */
const MIN_FIT_SCALE = 4;
/** How much of the paper stays on screen however far the view is panned, in pixels. */
const KEEP_VISIBLE = 48;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/**
 * The paper: the grid with its margin on every side. Text written further out, such as clues stacked several deep
 * or a long instruction, stretches the paper so the whole of its box, with a little padding, stays on it and inside
 * a fit.
 */
export function paperRect(cols: number, rows: number, boxes: readonly Rect[] = []): Rect {
  let left = -MARGIN;
  let top = -MARGIN;
  let right = cols + MARGIN;
  let bottom = rows + MARGIN;
  for (const box of boxes) {
    if (!Number.isFinite(box.x + box.y + box.width + box.height)) continue;
    left = Math.min(left, box.x - PAPER_PAD);
    top = Math.min(top, box.y - PAPER_PAD);
    right = Math.max(right, box.x + box.width + PAPER_PAD);
    bottom = Math.max(bottom, box.y + box.height + PAPER_PAD);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The view that centres the bounds in the room at the largest scale that leaves the gutter on every side. */
export function fitView(bounds: Rect, room: Size): View {
  const fit = Math.min((room.width - 2 * GUTTER) / bounds.width, (room.height - 2 * GUTTER) / bounds.height);
  const scale = Number.isFinite(fit) && fit > MIN_FIT_SCALE ? fit : MIN_FIT_SCALE;
  return {
    scale,
    x: (room.width - bounds.width * scale) / 2 - bounds.x * scale,
    y: (room.height - bounds.height * scale) / 2 - bounds.y * scale,
  };
}

/** How far the view may zoom out and in, given the fitted scale. Small grids still reach a close working size. */
export function zoomLimits(fitScale: number): { min: number; max: number } {
  return { min: fitScale * 0.25, max: Math.max(fitScale * 8, 256) };
}

/** Zooms by a factor within the limits while the drawing under the anchor pixel stays under it. */
export function zoomAbout(view: View, anchor: Point, factor: number, limits: { min: number; max: number }): View {
  const scale = clamp(view.scale * factor, limits.min, limits.max);
  if (!Number.isFinite(scale) || scale <= 0) return view;
  const ratio = scale / view.scale;
  return { scale, x: anchor.x - (anchor.x - view.x) * ratio, y: anchor.y - (anchor.y - view.y) * ratio };
}

/** Moves the view no further than keeps a strip of the bounds on screen, so the paper cannot be lost. */
export function clampView(view: View, bounds: Rect, room: Size): View {
  const axis = (origin: number, start: number, length: number, space: number): number => {
    const keep = Math.min(KEEP_VISIBLE, space / 2, (length * view.scale) / 2);
    const min = keep - (start + length) * view.scale;
    const max = space - keep - start * view.scale;
    return min <= max ? clamp(origin, min, max) : (min + max) / 2;
  };
  return {
    scale: view.scale,
    x: axis(view.x, bounds.x, bounds.width, room.width),
    y: axis(view.y, bounds.y, bounds.height, room.height),
  };
}

/** The drawing position under a canvas pixel. */
export function toCell(view: View, pixel: Point): Point {
  return { x: (pixel.x - view.x) / view.scale, y: (pixel.y - view.y) / view.scale };
}

/** The canvas pixel of a drawing position. */
export function toPixel(view: View, cell: Point): Point {
  return { x: view.x + cell.x * view.scale, y: view.y + cell.y * view.scale };
}

/**
 * The zoom factor for one wheel event. A mouse notch is about a sixth; a pinch, which browsers report as a wheel
 * with Ctrl held and small deltas, is scaled up to feel direct.
 */
export function wheelFactor(deltaY: number, deltaMode: number, pinch: boolean, pageHeight: number): number {
  const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? pageHeight : 1);
  if (!Number.isFinite(pixels)) return 1;
  return Math.exp(-clamp(pixels, -480, 480) * (pinch ? 0.01 : 0.0015));
}

/** The zoom as a whole percentage of the fitted scale: a fitted drawing is at 100. */
export function zoomPercent(scale: number, fitScale: number): number {
  const percent = Math.round((scale / fitScale) * 100);
  return Number.isFinite(percent) ? percent : 100;
}
