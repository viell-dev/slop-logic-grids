import { expect, it } from "vitest";
import { Board, proofOf } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { different, given, linesOf } from "../src/testing/solving";

it("has one solution, which End shows, with a whole row among its givens", () => {
  const board = new Board(example("four-elements"));
  const symbols = ["🜁", "🜂", "🜃", "🜄"];
  const boxes = [0, 2, 8, 10].map((first) => [first, first + 1, first + 4, first + 5]);
  const always = [...linesOf(4, 4), ...boxes].map((cells) => different<string>(cells));
  expect(board.texts().slice(0, 4)).toEqual(symbols.map((symbol, i) => [i, symbol]));
  // Three symbols of a row leave one for the fourth cell, so one given could go from a row that is given whole.
  expect(proofOf(16, symbols, always, board.texts().map(([cell, symbol]) => given(cell, symbol)))).toEqual({ solutions: [board.solution()], spare: 4 });
});
