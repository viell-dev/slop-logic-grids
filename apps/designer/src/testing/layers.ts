import type { Lattice } from "../geometry/lattice";
import { readInteger, type Point } from "../geometry/names";

/** How far apart the layers lie on the sheet. */
const APART = 10;

/** Two or more stacked layers of squares, drawn beside each other. Only tests use it: a third axis runs through them. */
export function layers(prefix = ""): Lattice {
  const start = prefix.length + 2;
  const read = (name: string) => name.slice(start).split(",").map((part) => parseInt(part, 10)) as [number, number, number];
  const name = (letter: string, ...parts: (number | string)[]) => `${prefix}${letter}:${parts.join(",")}`;
  const cellAt = ([x, y]: Point, near?: string) => {
    const z = near ? read(near)[2] : Math.round(x / APART);
    return name("f", Math.floor(x - z * APART), Math.floor(y), z);
  };
  return {
    axes: ["x", "y", "z"],
    corners(cell) {
      const [x, y, z] = read(cell);
      return [name("v", x, y, z), name("v", x + 1, y, z), name("v", x + 1, y + 1, z), name("v", x, y + 1, z)];
    },
    cells(corner) {
      const [x, y, z] = read(corner);
      return [name("f", x - 1, y - 1, z), name("f", x, y - 1, z), name("f", x, y, z), name("f", x - 1, y, z)];
    },
    point(corner) {
      const [x, y, z] = read(corner);
      return [x + z * APART, y];
    },
    cellAt,
    nearest: cellAt,
    side(a, b) {
      const [ax, ay, az] = read(a);
      const [bx, by, bz] = read(b);
      if (az !== bz) return null;
      if (ay === by && Math.abs(ax - bx) === 1) return name("e", Math.min(ax, bx), ay, az, "N");
      return ax === bx && Math.abs(ay - by) === 1 ? name("e", ax, Math.min(ay, by), az, "W") : null;
    },
    ends(side) {
      const [x, y, z] = read(side);
      return [name("v", x, y, z), side.endsWith("N") ? name("v", x + 1, y, z) : name("v", x, y + 1, z)];
    },
    beside(side) {
      const [x, y, z] = read(side);
      return [side.endsWith("N") ? name("f", x, y - 1, z) : name("f", x - 1, y, z), name("f", x, y, z)];
    },
    step(cell, axis, dir) {
      const at = read(cell);
      at[axis === "x" ? 0 : axis === "y" ? 1 : 2] += dir;
      return { cell: name("f", ...at), axis, dir };
    },
    // One number per line only holds while lines lie side by side, which those along z do not.
    lane: (cell, axis) => read(cell)[axis === "x" ? 1 : 0],
    heading: (axis) => (axis === "y" ? [0, 1] : [1, 0]),
    shift(place, from, to) {
      const [at, a, b] = [read(place), read(from), read(to)];
      const rest = place.slice(start).split(",").slice(3);
      return name(place[prefix.length]!, at[0] + b[0] - a[0], at[1] + b[1] - a[1], at[2] + b[2] - a[2], ...rest);
    },
    position(cell) {
      const [x, y, z] = read(cell);
      return { line: z * APART + y, at: x };
    },
    cell: (line, at) => name("f", at, ((line % APART) + APART) % APART, Math.floor(line / APART)),
    valid(place) {
      const [x, y, z, side, ...rest] = place.slice(start).split(",");
      if (!place.startsWith(prefix) || rest.length || [x, y, z].some((part) => readInteger(part ?? "") === null)) return false;
      const letter = place.slice(prefix.length, start);
      return letter === "e:" ? side === "N" || side === "W" : (letter === "f:" || letter === "v:") && side === undefined;
    },
  };
}
