import type { Lattice } from "./lattice";
import { readInteger, type Point } from "./names";

const HEIGHT = Math.sqrt(3) / 2;
const HEADINGS: Record<string, Point> = { r: [1, 0], q: [0.5, HEIGHT], s: [0.5, -HEIGHT] };

/**
 * Corners are `v:q,r`: q steps to the right, then r steps down to the right. Cells come in pairs. `f:q,r,L` hangs from
 * its flat side, `f:q,r,R` beside it stands on one. `N` is the flat side of L, `W` its left one and `E` the one both
 * share.
 */
export function triangle(prefix = ""): Lattice {
  const start = prefix.length + 2;
  const read = (name: string): [number, number] => {
    const comma = name.indexOf(",", start);
    return [parseInt(name.slice(start, comma), 10), parseInt(name.slice(comma + 1), 10)];
  };
  const f = (q: number, r: number, half: string) => `${prefix}f:${q},${r},${half}`;
  const v = (q: number, r: number) => `${prefix}v:${q},${r}`;
  const e = (q: number, r: number, side: string) => `${prefix}e:${q},${r},${side}`;
  const hangs = (cell: string) => cell.endsWith("L");
  const cellAt = ([x, y]: Point) => {
    const down = y / HEIGHT;
    const right = x - down / 2;
    const [q, r] = [Math.floor(right), Math.floor(down)];
    return f(q, r, right - q + down - r < 1 ? "L" : "R");
  };

  return {
    axes: ["r", "q", "s"],
    corners(cell) {
      const [q, r] = read(cell);
      return hangs(cell) ? [v(q, r), v(q + 1, r), v(q, r + 1)] : [v(q + 1, r), v(q + 1, r + 1), v(q, r + 1)];
    },
    cells(corner) {
      const [q, r] = read(corner);
      return [f(q, r, "L"), f(q - 1, r, "R"), f(q - 1, r, "L"), f(q - 1, r - 1, "R"), f(q, r - 1, "L"), f(q, r - 1, "R")];
    },
    point(corner) {
      const [q, r] = read(corner);
      return [q + r / 2, r * HEIGHT];
    },
    cellAt,
    nearest: cellAt,
    side(a, b) {
      const [aq, ar] = read(a);
      const [bq, br] = read(b);
      const [q, r] = [Math.min(aq, bq), Math.min(ar, br)];
      const [dq, dr] = [bq - aq, br - ar];
      if (dr === 0 && Math.abs(dq) === 1) return e(q, r, "N");
      if (dq === 0 && Math.abs(dr) === 1) return e(q, r, "W");
      return Math.abs(dq) === 1 && dq === -dr ? e(q, r, "E") : null;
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
    step(cell, axis, dir) {
      const [q, r] = read(cell);
      // A line of cells alternates: each step crosses one side, and every second step changes the pair.
      if (hangs(cell)) {
        if (dir === 1) return { cell: axis === "s" ? f(q, r - 1, "R") : f(q, r, "R"), axis, dir };
        return { cell: axis === "q" ? f(q, r - 1, "R") : f(q - 1, r, "R"), axis, dir };
      }
      if (dir === 1) return { cell: axis === "q" ? f(q, r + 1, "L") : f(q + 1, r, "L"), axis, dir };
      return { cell: axis === "s" ? f(q, r + 1, "L") : f(q, r, "L"), axis, dir };
    },
    lane(cell, axis) {
      const [q, r] = read(cell);
      if (axis === "r") return r;
      return axis === "q" ? q : q + r + (hangs(cell) ? 0 : 1);
    },
    heading: (axis) => HEADINGS[axis]!,
    shift(place, from, to) {
      if (hangs(from) !== hangs(to)) return null;
      const [q, r] = read(place);
      const [fq, fr] = read(from);
      const [tq, tr] = read(to);
      const rest = place.slice(start).replace(/^-?\d+,-?\d+/, "");
      return `${place.slice(0, start)}${q + tq - fq},${r + tr - fr}${rest}`;
    },
    position(cell) {
      const [q, r] = read(cell);
      return { line: r, at: 2 * q + (hangs(cell) ? 0 : 1) };
    },
    cell: (line, at) => f(Math.floor(at / 2), line, at % 2 === 0 ? "L" : "R"),
    valid(name) {
      if (!name.startsWith(prefix)) return false;
      const [q, r, last, ...rest] = name.slice(start).split(",");
      if (rest.length || readInteger(q ?? "") === null || readInteger(r ?? "") === null) return false;
      switch (name.slice(prefix.length, start)) {
        case "f:": return last === "L" || last === "R";
        case "e:": return last === "N" || last === "W" || last === "E";
        case "v:": return last === undefined;
        default: return false;
      }
    },
  };
}
