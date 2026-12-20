import { expect, it } from "vitest";
import { Board, givens, proofOf } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { linesOf, type Rule } from "../src/testing/solving";

it("has one solution, which End shows, and needs every digit", () => {
  const board = new Board(example("binary-strip"));
  const always = linesOf(8, 4).flatMap((cells): Rule<number>[] => [
    { cells, holds: (values) => [0, 1].every((digit) => values.filter((value) => value === digit).length <= cells.length / 2) },
    ...cells.slice(2).map((_, i): Rule<number> => ({ cells: cells.slice(i, i + 3), holds: ([a, b, c]) => a === undefined || a !== b || b !== c })),
  ]);
  expect(proofOf(32, [0, 1], always, givens(board))).toEqual({ solutions: [board.solution()], spare: 0 });
  // Zeros are among the givens, and the small digits stand in cells that End fills with one of them.
  expect(board.texts().filter(([, text]) => text === "0")).toHaveLength(3);
  const small = board.marks("text").map(([key]) => key.slice("text|".length)).filter((place) => place.includes("#"));
  expect(small.map((place) => [board.text(place), board.text(place.slice(0, place.indexOf("#")), "end")])).toEqual([["01", "1"], ["01", "0"]]);
});
