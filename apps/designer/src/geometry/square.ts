import type { Lattice } from "./lattice";
import { readInteger, type Point } from "./names";

/** Cells are `f:column,row`. `e:3,4,N` is the side above that cell, `e:3,4,W` the one to its left. */
export function square(prefix = ""): Lattice {
  const start = prefix.length + 2;
  const read = (name: string): [number, number] => {
    const comma = name.indexOf(",", start);
    return [parseInt(name.slice(start, comma), 10), parseInt(name.slice(comma + 1), 10)];
  };
  const f = (c: number, r: number) => `${prefix}f:${c},${r}`;
  const v = (c: number, r: number) => `${prefix}v:${c},${r}`;
  const e = (c: number, r: number, side: string) => `${prefix}e:${c},${r},${side}`;
  const cellAt = ([x, y]: Point) => f(Math.floor(x), Math.floor(y));

  return {
    axes: ["x", "y"],
    corners(cell) {
      const [c, r] = read(cell);
      return [v(c, r), v(c + 1, r), v(c + 1, r + 1), v(c, r + 1)];
    },
    cells(corner) {
      const [c, r] = read(corner);
      return [f(c - 1, r - 1), f(c, r - 1), f(c, r), f(c - 1, r)];
    },
    point: (corner) => read(corner),
    cellAt,
    nearest: cellAt,
    side(a, b) {
      const [ac, ar] = read(a);
      const [bc, br] = read(b);
      if (ar === br && Math.abs(ac - bc) === 1) return e(Math.min(ac, bc), ar, "N");
      if (ac === bc && Math.abs(ar - br) === 1) return e(ac, Math.min(ar, br), "W");
      return null;
    },
    ends(side) {
      const [c, r] = read(side);
      return [v(c, r), side.endsWith("N") ? v(c + 1, r) : v(c, r + 1)];
    },
    beside(side) {
      const [c, r] = read(side);
      return [side.endsWith("N") ? f(c, r - 1) : f(c - 1, r), f(c, r)];
    },
    step(cell, axis, dir) {
      const [c, r] = read(cell);
      return { cell: axis === "x" ? f(c + dir, r) : f(c, r + dir), axis, dir };
    },
    lane: (cell, axis) => read(cell)[axis === "x" ? 1 : 0],
    heading: (axis) => (axis === "x" ? [1, 0] : [0, 1]),
    shift(place, from, to) {
      const [c, r] = read(place);
      const [fc, fr] = read(from);
      const [tc, tr] = read(to);
      const rest = place.slice(start).replace(/^-?\d+,-?\d+/, "");
      return `${place.slice(0, start)}${c + tc - fc},${r + tr - fr}${rest}`;
    },
    position(cell) {
      const [c, r] = read(cell);
      return { line: r, at: c };
    },
    cell: (line, at) => f(at, line),
    valid(name) {
      if (!name.startsWith(prefix)) return false;
      const [c, r, side, ...rest] = name.slice(start).split(",");
      if (rest.length || readInteger(c ?? "") === null || readInteger(r ?? "") === null) return false;
      const letter = name.slice(prefix.length, start);
      return letter === "e:" ? side === "N" || side === "W" : (letter === "f:" || letter === "v:") && side === undefined;
    },
  };
}
