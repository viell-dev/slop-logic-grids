/**
 * How an area is drawn. Its outline runs inset from the rim of its cells, as a cage's does, or along the rim itself, as a
 * region's does, and its wash covers its cells. Round corners turn each corner in an arc as wide as the cell allows, so
 * that a round area over two cells is a pill.
 */
import type { AreaLook } from "../document/design";
import type { Point } from "../geometry/names";
import { add, cross, distance, dot, scale, subtract } from "../geometry/shape";
import { dashes } from "./borderShapes";
import { partedPath, roundedPath, unitOf } from "./outlinePath";
import { path, type Shape } from "./shapes";
import { pixels } from "./units";

/** How far an outline of dashes or a line lies inside the rim of the cells, in cells. */
export const AREA_INSET = 0.1;

/** What an area needs to be drawn: the rims of its cells on the sheet, a cell's inner radius, and the grid's unit. */
export interface AreaRims {
  /** Outer rims and the rims of holes, as outlinesOf gives them, with points on the sheet. */
  rims: readonly (readonly Point[])[];
  /** The radius of the widest circle that fits in a cell, on the sheet. */
  inner: number;
  unit: number;
}

/** The wash of an area over its cells, with holes left open. Nothing without a wash. */
export function washShapes(look: AreaLook, { rims, inner }: AreaRims): Shape[] {
  if (!look.wash) return [];
  const d = rims.map((rim) => roundedPath(tidy(rim), look.round ? inner : 0)).join("");
  return [path(d, { fill: look.wash, "fill-rule": "evenodd", stroke: "none" })];
}

/**
 * The outline of an area, in the ink it shows in, left open where it passes under the boxes given, as under a total with a
 * halo. Nothing for an area without one.
 */
export function outlineShapes(look: AreaLook, { rims, inner, unit }: AreaRims, ink: string, boxes: readonly (readonly Point[])[] = []): Shape[] {
  if (look.outline === "none") return [];
  const inset = look.outline === "sides" ? 0 : AREA_INSET * unit;
  const side = Math.sign(rims.reduce((sum, rim) => sum + areaOf(rim), 0)) || 1;
  const loops = rims.map((rim) => insetBy(tidy(rim), inset, side));
  const radius = look.round ? Math.max(0, inner - inset) : 0;
  const width = pixels(look.width * unit);
  return loops.flatMap((loop) => {
    const length = loop.reduce((sum, p, i) => sum + distance(p, loop[(i + 1) % loop.length]!), 0);
    const dashed = look.outline === "dashes" ? dashes("dashed", width, pixels(length)) : {};
    const d = (boxes.length ? partedPath(loop, radius, boxes) : null) ?? roundedPath(loop, radius);
    return d ? [path(d, {
      fill: "none", stroke: ink, "stroke-width": width, "stroke-linejoin": look.outline === "sides" ? "miter" : "round", ...dashed,
    })] : [];
  });
}

/** Twice the area a loop encloses, positive or negative by the way it goes round. */
const areaOf = (loop: readonly Point[]): number => loop.reduce((sum, p, i) => sum + cross(p, loop[(i + 1) % loop.length]!), 0);

/** A loop without the points where it goes on straight, which have no corner to turn. */
function tidy(loop: readonly Point[]): Point[] {
  return loop.filter((p, i) => {
    const before = loop[(i + loop.length - 1) % loop.length]!;
    const after = loop[(i + 1) % loop.length]!;
    return Math.abs(cross(subtract(p, before), subtract(after, p))) > 1e-9 * distance(before, after) ** 2;
  });
}

/**
 * A loop moved inward by a distance. The cells lie on the same side of every loop of a group, because the rims of holes
 * go the other way round, so one side serves them all: the left of the way with the outer rims going round positively.
 */
function insetBy(loop: readonly Point[], by: number, side: number): Point[] {
  if (!by) return [...loop];
  const inward = (from: Point, to: Point): Point => {
    const [x, y] = unitOf(subtract(to, from));
    return scale([-y, x], side);
  };
  return loop.map((p, i) => {
    const before = loop[(i + loop.length - 1) % loop.length]!;
    const after = loop[(i + 1) % loop.length]!;
    const [one, two] = [inward(before, p), inward(p, after)];
    // Where the two sides meet once both have moved in.
    return add(p, scale(add(one, two), by / (1 + dot(one, two))));
  });
}
