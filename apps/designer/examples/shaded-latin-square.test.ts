import { expect, it } from "vitest";
import type { FillMark } from "../src/document/design";
import { Board, givens, proofOf } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { different, linesOf, type Rule } from "../src/testing/solving";

it("has one solution, which End shows, and needs every digit and every shaded cell", () => {
  const board = new Board(example("shaded-latin-square"));
  const shades = board.marks<FillMark>("fill").map(([key, { look }]): Rule<number> => {
    const odd = look.paint === "#cdc7ba";
    if (!odd) expect(look.paint).toBe("#2f9c95");
    return { cells: [board.at(key.slice("fill|".length))], holds: ([digit]) => digit === undefined || (digit % 2 === 1) === odd };
  });
  expect(shades).toHaveLength(6);
  expect(proofOf(25, [1, 2, 3, 4, 5], linesOf(5, 5).map(different), [...givens(board), ...shades])).toEqual({ solutions: [board.solution()], spare: 0 });
});
