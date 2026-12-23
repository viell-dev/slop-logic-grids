import type { Kind } from "./kind.ts";

const read = (name: string): [number, number] => {
  const [q, r] = name.slice(2).split(",");
  return [Number(q), Number(r)];
};
const f = (q: number, r: number, half: "L" | "R") => `f:${q},${r},${half}`;
const v = (q: number, r: number) => `v:${q},${r}`;
const e = (q: number, r: number, side: "N" | "W" | "E") => `e:${q},${r},${side}`;
const half = (cell: string) => (cell.endsWith("L") ? 0 : 1);

/**
 * Corners are `v:q,r`: q steps to the right, then r steps down to the right. Cells come in pairs. `f:q,r,L` hangs from
 * its flat side, `f:q,r,R` beside it stands on one. `N` is the flat side of L, `W` its left one and `E` the one both
 * share.
 */
export const triangle: Kind = {
  name: "triangle",
  corners(cell) {
    const [q, r] = read(cell);
    return half(cell) === 0 ? [v(q, r), v(q + 1, r), v(q, r + 1)] : [v(q + 1, r), v(q + 1, r + 1), v(q, r + 1)];
  },
  sides(cell) {
    const [q, r] = read(cell);
    return half(cell) === 0 ? [e(q, r, "N"), e(q, r, "E"), e(q, r, "W")] : [e(q + 1, r, "W"), e(q, r + 1, "N"), e(q, r, "E")];
  },
  ends(side) {
    const [q, r] = read(side);
    if (side.endsWith("N")) return [v(q, r), v(q + 1, r)];
    return side.endsWith("W") ? [v(q, r), v(q, r + 1)] : [v(q + 1, r), v(q, r + 1)];
  },
  beside(side) {
    const [q, r] = read(side);
    if (side.endsWith("N")) return [f(q, r - 1, "R"), f(q, r, "L")];
    return side.endsWith("W") ? [f(q - 1, r, "R"), f(q, r, "L")] : [f(q, r, "L"), f(q, r, "R")];
  },
  around(corner) {
    const [q, r] = read(corner);
    return [f(q, r, "L"), f(q - 1, r, "R"), f(q - 1, r, "L"), f(q - 1, r - 1, "R"), f(q, r - 1, "L"), f(q, r - 1, "R")];
  },
  axes: [
    {
      family: "row", ahead: "right", back: "left",
      lane: (cell) => read(cell)[1], along: (cell) => 2 * read(cell)[0] + half(cell),
    },
    {
      family: "falling strip", ahead: "down right", back: "up left",
      lane: (cell) => read(cell)[0], along: (cell) => 2 * read(cell)[1] + half(cell),
    },
    {
      family: "rising strip", ahead: "up right", back: "down left",
      lane: (cell) => read(cell)[0] + read(cell)[1] + half(cell), along: (cell) => 2 * read(cell)[0] + half(cell),
    },
  ],
  // The side opposite to a side of a triangle is a corner.
  straight: false,
  cell: (line, at) => f(Math.floor(at / 2), line, at % 2 === 0 ? "L" : "R"),
  // One large triangle that stands on a side of `wide` cells, or only its lowest `high` rows.
  board: (wide, high) => Array.from({ length: Math.min(wide, high) }, (_, k) => {
    const r = wide - Math.min(wide, high) + k;
    return [r, 2 * (wide - 1 - r) + 1, 2 * (wide - 1) + 1];
  }),
};
