import { describe, expect, it } from "vitest";
import { toField, toSheet } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { around, distance } from "../geometry/shape";
import { chance, samples } from "../testing/kinds";
import { nearbyDots } from "./overlay";
import { circlePath } from "./units";

describe.each(samples())("The faint dots around the pointer on $name", ({ field }) => {
  it("stand on every corner near it that touches no printed cell, also on both sides of a gap", () => {
    const random = chance(7);
    for (let i = 0; i < 40; i++) {
      const p: Point = [random() * 16 - 5, random() * 16 - 5];
      const own = toField(field, p);
      const first = field.lattice.nearest(own);
      // All cells within a few steps, one corner at a time, however long that takes.
      let cells = new Set(first ? [first] : []);
      for (let step = 0; step < 5; step++) cells = new Set([...cells].flatMap((cell) => around(field.lattice, cell)));
      const points = [...cells].flatMap((cell) => field.lattice.corners(cell)
        .filter((corner) => !field.lattice.cells(corner).some((other) => field.cells.has(other)))
        .map((corner) => field.lattice.point(corner, cell))
        .filter((point) => distance(point, own) <= 2.6));
      const dots = nearbyDots(field, p).map(({ attributes }) => attributes.d);
      expect(new Set(dots)).toEqual(new Set(points.map((point) => circlePath(toSheet(field, point), 0.032 * field.unit))));
      expect(dots).toHaveLength(new Set(dots).size);
    }
  });
});
