import { expect, it } from "vitest";
import { keyOf, type AreaMark } from "../src/document/design";
import { around } from "../src/geometry/shape";
import { example } from "../src/testing/pictures";

it("has one placement of non-touching stars with one in every region, row and column", () => {
  const document = example("one-star-per-region");
  const { lattice, cells } = document.fields.list[0]!;
  const regions = [...document.marks("start").values()].map((mark) => (mark as AreaMark).cells);
  expect(regions.flat().sort()).toEqual([...cells].sort());
  const choices = regions.reduce<string[][]>((ways, region) =>
    ways.flatMap((way) => region.map((cell) => [...way, cell])), [[]]);
  expect(choices).toHaveLength(2520);
  const solutions = choices.filter((stars) =>
    lattice.axes.every((axis) => new Set(stars.map((cell) => lattice.lane(cell, axis))).size === stars.length)
    && stars.every((cell) => around(lattice, cell).every((other) => other === cell || !stars.includes(other))));
  expect(solutions.map((stars) => stars.map((star) => keyOf("symbol", star)).sort())).toEqual([[...document.marks("end").keys()].sort()]);
});
