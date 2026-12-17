import type { Lattice } from "./lattice";
import { square } from "./square";
import { triangle } from "./triangle";

export interface Kind {
  lattice: (prefix: string) => Lattice;
  /** What a line of cells along each axis is called. */
  lines: Readonly<Record<string, string>>;
}

/** Every kind of grid. Adding one takes its own file and one entry here. */
export const KINDS = {
  square: { lattice: square, lines: { x: "row", y: "column" } },
  triangle: { lattice: triangle, lines: { r: "row", q: "\\ strip", s: "/ strip" } },
} satisfies Record<string, Kind>;

export type KindName = keyof typeof KINDS;
export const isKind = (name: unknown): name is KindName => typeof name === "string" && Object.hasOwn(KINDS, name);
