import { expect, it } from "vitest";
import { keyOf } from "../src/document/design";
import { Board, givens, proofOf } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { different, linesOf } from "../src/testing/solving";

it("needs all five printed digits for one answer and shades the even givens too", () => {
  const board = new Board(example("shaded-latin-board"));
  const clues = givens(board);
  expect(clues).toHaveLength(5);
  const answer = board.solution();
  expect(proofOf(16, [1, 2, 3, 4], linesOf(4, 4).map(different), clues)).toEqual({ solutions: [answer], spare: 0 });
  const even = board.cells.filter((_, i) => answer[i] === "2" || answer[i] === "4");
  expect(board.marks("fill")).toEqual([]);
  expect(board.marks("fill", "end").map(([key]) => key).sort()).toEqual(even.map((cell) => keyOf("fill", cell)).sort());
});
