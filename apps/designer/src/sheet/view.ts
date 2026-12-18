import type { Point } from "../geometry/names";
import type { Bounds } from "../geometry/outline";
import { UNIT } from "./units";

/** How the sheet lies in the window: the zoom, 1 being 56 px to a unit, and the pixel where its origin is. */
export interface View { zoom: number; x: number; y: number }
export interface Size { width: number; height: number }

const LEAST = 0.05;
const MOST = 8;
/** Where Fit stops, so that a small grid is not stretched. */
const FIT_MOST = 1.4;
/** Room that Fit and Home leave around what they show, in sheet units. */
const MARGIN = 0.75;

const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));

export const toPixel = (view: View, [x, y]: Point): Point => [view.x + x * UNIT * view.zoom, view.y + y * UNIT * view.zoom];
export const fromPixel = (view: View, [x, y]: Point): Point => [(x - view.x) / (UNIT * view.zoom), (y - view.y) / (UNIT * view.zoom)];

/** Zooms so that the point of the sheet under this pixel stays under it. */
export function zoomAt(view: View, [x, y]: Point, zoom: number): View {
  const next = clamp(zoom, LEAST, MOST);
  const ratio = next / view.zoom;
  return { zoom: next, x: x - (x - view.x) * ratio, y: y - (y - view.y) * ratio };
}

/** Centres bounds in the window, as large as they fit and no larger than `most`, with at least so many pixels of `room` on each side. */
export function show(bounds: Bounds, window: Size, most = FIT_MOST, room: Size = { width: 0, height: 0 }): View {
  const [width, height] = [bounds.right - bounds.left, bounds.bottom - bounds.top];
  const zoomOf = (space: number, least: number, length: number) => Math.min(space / (length + 2 * MARGIN), (space - 2 * least) / length) / UNIT;
  const zoom = clamp(Math.min(zoomOf(window.width, room.width, width), zoomOf(window.height, room.height, height)), LEAST, most);
  const centre: Point = [(bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2];
  // Whole pixels keep thin lines as sharp in the middle of the window as anywhere else.
  return {
    zoom,
    x: Math.round(window.width / 2 - centre[0] * UNIT * zoom),
    y: Math.round(window.height / 2 - centre[1] * UNIT * zoom),
  };
}

/** The zoom after one turn of the wheel. A pinch arrives as small turns and is scaled up to feel direct. */
export function wheelZoom(zoom: number, delta: number, pinch: boolean): number {
  return zoom * Math.exp(-clamp(delta, -480, 480) * (pinch ? 0.01 : 0.0015));
}

/** The next round step, for the buttons and keys. */
const STEPS = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const next = direction === 1 ? STEPS.find((step) => step > zoom * 1.01) : STEPS.findLast((step) => step < zoom * 0.99);
  return next ?? zoom;
}
