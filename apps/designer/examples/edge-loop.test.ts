import { expect, it } from "vitest";
import { sidesOf } from "../src/geometry/shape";
import { Board, proofOf } from "../src/testing/boards";
import { isOneLoop, passesOnce } from "../src/testing/loops";
import { example } from "../src/testing/pictures";
import { given, type Rule } from "../src/testing/solving";

it("has one loop, which End shows, and needs every number and both crosses", () => {
  const board = new Board(example("edge-loop"));
  const { lattice } = board.document.fields.get("g1")!;
  const sides = [...new Set(board.cells.flatMap((cell) => sidesOf(lattice, cell)))];
  const edges = sides.map((side) => lattice.ends(side));
  // A number counts the sides of its cell that the loop uses.
  const numbers = board.texts().map(([cell, text]): Rule<number> => ({
    cells: sidesOf(lattice, board.cells[cell]!).map((side) => sides.indexOf(side)),
    holds: (values) => {
      const on = values.filter((value) => value === 1).length;
      return on <= Number(text) && on + values.filter((value) => value === undefined).length >= Number(text);
    },
  }));
  const crosses = board.marks("symbol").map(([key]) => given(sides.indexOf(key.slice("symbol|".length)), 0));
  expect([numbers.length, crosses.length, board.texts().some(([, text]) => text === "0")]).toEqual([7, 2, true]);
  const drawn = new Set(board.marks("border", "end").map(([key]) => key.slice("border|".length)));
  const { solutions, spare } = proofOf(sides.length, [0, 1], passesOnce(edges), [...numbers, ...crosses], isOneLoop(edges));
  expect(solutions).toEqual([sides.map((side) => (drawn.has(side) ? "1" : "0"))]);
  expect(spare).toBe(0);
});
