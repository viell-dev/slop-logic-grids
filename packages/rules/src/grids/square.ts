import type { Kind } from "./kind.ts";

const read = (name: string): [number, number] => {
  const [c, r] = name.slice(2).split(",");
  return [Number(c), Number(r)];
};
const f = (c: number, r: number) => `f:${c},${r}`;
const v = (c: number, r: number) => `v:${c},${r}`;
/** `N` is the side above a cell, `W` the one to its left. */
const e = (c: number, r: number, side: "N" | "W") => `e:${c},${r},${side}`;

/** Cells are `f:column,row`. */
export const square: Kind = {
  name: "square",
  corners(cell) {
    const [c, r] = read(cell);
    return [v(c, r), v(c + 1, r), v(c + 1, r + 1), v(c, r + 1)];
  },
  sides(cell) {
    const [c, r] = read(cell);
    return [e(c, r, "N"), e(c + 1, r, "W"), e(c, r + 1, "N"), e(c, r, "W")];
  },
  ends(side) {
    const [c, r] = read(side);
    return [v(c, r), side.endsWith("N") ? v(c + 1, r) : v(c, r + 1)];
  },
  beside(side) {
    const [c, r] = read(side);
    return [side.endsWith("N") ? f(c, r - 1) : f(c - 1, r), f(c, r)];
  },
  around(corner) {
    const [c, r] = read(corner);
    return [f(c - 1, r - 1), f(c, r - 1), f(c, r), f(c - 1, r)];
  },
  axes: [
    { family: "row", ahead: "right", back: "left", lane: (cell) => read(cell)[1], along: (cell) => read(cell)[0] },
    { family: "column", ahead: "down", back: "up", lane: (cell) => read(cell)[0], along: (cell) => read(cell)[1] },
  ],
  straight: true,
  cell: (line, at) => f(at, line),
  board: (wide, high) => Array.from({ length: high }, (_, r) => [r, 0, wide - 1]),
};
