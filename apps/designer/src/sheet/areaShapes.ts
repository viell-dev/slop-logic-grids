/**
 * How an area is drawn. Its outline runs inset from the rim of its cells, as a cage's does, or along the rim itself, as a
 * region's does, and its wash covers its cells. Round corners turn each corner in an arc as wide as the cell allows, so
 * that a round area over two cells is a pill.
 */
import type { AreaLook } from "../document/design";
import type { Point } from "../geometry/names";
import { cross, distance, subtract } from "../geometry/shape";
import { dashes } from "./borderShapes";
import { areaOf, insetBy, partedPaths, roundedPath } from "./outlinePath";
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

/** Where the outline of an area runs, loop by loop, and how far inside the rim of its cells. Nowhere for an area without one. */
export function outlineLoops(look: AreaLook, { rims, unit }: AreaRims): { inset: number; loops: Point[][] } {
  if (look.outline === "none") return { inset: 0, loops: [] };
  const inset = look.outline === "sides" ? 0 : AREA_INSET * unit;
  const side = Math.sign(rims.reduce((sum, rim) => sum + areaOf(rim), 0)) || 1;
  return { inset, loops: rims.map((rim) => insetBy(tidy(rim), inset, side)) };
}

/**
 * The outline of an area, in the ink it shows in, left open where it passes under the boxes given, as under a total with a
 * halo. Nothing for an area without one.
 */
export function outlineShapes(look: AreaLook, { rims, inner, unit }: AreaRims, ink: string, boxes: readonly (readonly Point[])[] = []): Shape[] {
  const { inset, loops } = outlineLoops(look, { rims, inner, unit });
  const radius = look.round ? Math.max(0, inner - inset) : 0;
  const width = pixels(look.width * unit);
  return loops.flatMap((loop) => {
    const length = loop.reduce((sum, p, i) => sum + distance(p, loop[(i + 1) % loop.length]!), 0);
    const stretches = (boxes.length ? partedPaths(loop, radius, boxes) : null) ?? [{ d: roundedPath(loop, radius), length }];
    // The dashes of every stretch fit its own length, so that none of them ends in a speck.
    return stretches.map((stretch) => path(stretch.d, {
      fill: "none", stroke: ink, "stroke-width": width, "stroke-linejoin": look.outline === "sides" ? "miter" : "round",
      ...(look.outline === "dashes" ? dashes("dashed", width, pixels(stretch.length)) : {}),
    }));
  });
}

/** A loop without the points where it goes on straight, which have no corner to turn. */
function tidy(loop: readonly Point[]): Point[] {
  return loop.filter((p, i) => {
    const before = loop[(i + loop.length - 1) % loop.length]!;
    const after = loop[(i + 1) % loop.length]!;
    return Math.abs(cross(subtract(p, before), subtract(after, p))) > 1e-9 * distance(before, after) ** 2;
  });
}
