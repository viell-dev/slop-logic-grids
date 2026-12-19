/**
 * What lies above what. Every kind of mark has a group, and the groups have an order. An author who brings a mark forward
 * or sends it back moves it past whole groups, so that a thermometer brought over a route still lies under the digits, also
 * under those that are written later.
 */
import { kindOf, type Key, type Mark, type MarkKind } from "../document/design";
import type { Drawing } from "../document/document";

/** The groups, from the bottom up. The guides help while editing, and no picture of the design has them. */
export const LAYERS = [
  "paper", "guides", "start wash", "start fill", "start backing", "end wash", "end fill", "end backing", "printed", "start area", "start line", "start border",
  "start symbol", "end area", "end line", "end border", "end symbol", "start text", "end text",
] as const;
export type Group = (typeof LAYERS)[number];

/** A group, or where its marks go that were brought some groups forward or sent back: `start line +1`, `start line -2`. */
export type Layer = Group | `${Group} ${"+" | "-"}${number}`;

const heights = new Map<Layer, number>([["paper", -Infinity], ["guides", -Number.MAX_VALUE]]);

/**
 * How high a layer lies among the others. One step forward goes past the group itself and lies halfway to the next one,
 * the second step past that one as well, and back it is the same. Of marks that have come to lie between the same two
 * groups, those lie higher whose own group does. The paper and the guides are always at the bottom.
 */
export function heightOf(layer: Layer): number {
  let height = heights.get(layer);
  if (height === undefined) {
    const [, group, steps] = /^(.+?)(?: ([+-]\d+))?$/.exec(layer)!;
    const own = LAYERS.indexOf(group as Group);
    const z = Number(steps ?? 0);
    heights.set(layer, (height = own + z - Math.sign(z) / 2 + own / 1000));
  }
  return height;
}

const moved = (group: Group, z = 0): Layer => (z ? `${group} ${z > 0 ? "+" : "-"}${Math.abs(z)}` : group);

/** The layer of a mark. The outline of an area lies above the printed lines, and a text above everything. */
export const layerOf = (drawing: Drawing, key: Key, { z }: Mark): Layer => moved(`${drawing} ${kindOf(key)}`, z);

/** The kinds with a part that lies with the fills: the wash of an area, and the backing of a text that fills its place. */
const UNDER: Partial<Record<MarkKind, "wash" | "backing">> = { area: "wash", text: "backing" };

/**
 * The layer of the part of a mark that lies with the fills, or that of the mark itself when it has no such part. The wash
 * of an area lies under the fills, so that a shaded cell shows in a tinted region. The backing of a whole place lies over
 * them, and under the lines and borders as they do. A mark that is brought forward goes in one piece. One that is sent back
 * takes this part along once it goes below it.
 */
export function layerUnder(drawing: Drawing, key: Key, mark: Mark): Layer {
  const own = layerOf(drawing, key, mark);
  const part = UNDER[kindOf(key)];
  const under: Layer = part ? `${drawing} ${part}` : own;
  return (mark.z ?? 0) <= 0 && heightOf(under) < heightOf(own) ? under : own;
}
