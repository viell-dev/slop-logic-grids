import { expect, it } from "vitest";
import type { AreaMark } from "../src/document/design";
import { Board } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { pair, solve } from "../src/testing/solving";

const SIZE = 6;

it("has one division, which End shows with six areas, and two of one size touch", () => {
  const board = new Board(example("rectangle-division"));
  const numbers = board.texts().map(([cell, text]) => ({ cell, size: Number(text) }));
  expect(numbers.reduce((sum, { size }) => sum + size, 0)).toBe(SIZE * SIZE);
  const upTo = [...Array(SIZE).keys()];
  const rectangles = upTo.flatMap((x) => upTo.flatMap((y) => upTo.slice(x).flatMap((right) => upTo.slice(y).map((bottom) =>
    board.cells.flatMap((_, cell) => (cell % SIZE >= x && cell % SIZE <= right && cell >= y * SIZE && cell < (bottom + 1) * SIZE ? [cell] : []))))));
  // One rectangle for each number, which holds no other number, and no cell lies in two.
  const own = numbers.map(({ cell, size }, i) => ({ cells: [i], holds: ([one]: readonly (number[] | undefined)[]) =>
    one === undefined || (one.length === size && one.includes(cell) && numbers.every((other) => other.cell === cell || !one.includes(other.cell))) }));
  const apart = numbers.flatMap((_, a) => numbers.slice(a + 1).map((_, i) => pair<number[]>(a, a + 1 + i, (one, other) => !one.some((cell) => other.includes(cell)))));
  const areas = board.marks<AreaMark>("area", "end").map(([, { cells }]) => cells.map((cell) => board.at(cell)).sort((a, b) => a - b));
  const solutions = solve(numbers.length, rectangles, [...own, ...apart]);
  expect(solutions.map((some) => some.map(String).sort())).toEqual([areas.map(String).sort()]);
  const touching = areas.flatMap((one) => areas.filter((other) => other !== one && other.length === one.length && one.some((cell) => other.includes(cell + SIZE))));
  expect(touching).toHaveLength(1);
});
