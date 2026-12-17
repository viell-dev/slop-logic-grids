/** Paths of a pointer for tests that try many of them. */
import type { Field } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { outlineOf } from "../geometry/shape";

type Random = () => number;

/** A point somewhere in a printed cell. */
export function pointIn(field: Field, random: Random): Point {
  const cells = [...field.cells];
  const corners = outlineOf(field.lattice, cells[Math.floor(random() * cells.length)]!);
  const weights = corners.map(() => random());
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const at = (axis: 0 | 1) => corners.reduce((sum, corner, i) => sum + (corner[axis] * weights[i]!) / total, 0);
  return [at(0), at(1)];
}

/** A path with a few bends. */
export const wander = (field: Field, random: Random): Point[] =>
  Array.from({ length: 2 + Math.floor(random() * 4) }, () => pointIn(field, random));

/** The same path in more and shorter movements. */
export function chopped(path: readonly Point[], random: Random): Point[] {
  return path.flatMap((p, i) => {
    const next = path[i + 1];
    if (!next) return [p];
    const stops = Array.from({ length: Math.floor(random() * 4) }, random).sort();
    return [p, ...stops.map((t): Point => [p[0] + (next[0] - p[0]) * t, p[1] + (next[1] - p[1]) * t])];
  });
}
