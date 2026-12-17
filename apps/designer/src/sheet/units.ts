import type { Point } from "../geometry/names";

/** Pixels for one sheet unit at 100%. Everything on the sheet is drawn at this size and then scaled by the view. */
export const UNIT = 56;

const round = (value: number): number => Math.round(value * 100) / 100 || 0;
const at = ([x, y]: Point): string => `${round(x * UNIT)} ${round(y * UNIT)}`;

/** Path data for points in sheet units. */
export const closedPath = (points: readonly Point[]): string => `M${points.map(at).join("L")}Z`;
export const openPath = (points: readonly Point[]): string => `M${points.map(at).join("L")}`;
export function circlePath([x, y]: Point, radius: number): string {
  const r = pixels(radius);
  return `${openPath([[x - radius, y]])}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0`;
}
export const pixels = (units: number): number => round(units * UNIT);
