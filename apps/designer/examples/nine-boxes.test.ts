import { expect, it } from "vitest";
import { Board, givens } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { different, linesOf, solve } from "../src/testing/solving";

it("has twenty-five givens and one solution", () => {
  const board = new Board(example("nine-boxes"));
  const upTo = [...Array(9).keys()];
  const boxes = upTo.map((box) => upTo.map((i) => (Math.floor(box / 3) * 3 + Math.floor(i / 3)) * 9 + (box % 3) * 3 + (i % 3)));
  expect(givens(board)).toHaveLength(25);
  const solutions = solve(81, [1, 2, 3, 4, 5, 6, 7, 8, 9], [...[...linesOf(9, 9), ...boxes].map((cells) => different<number>(cells)), ...givens(board)]);
  expect(solutions.map((digits) => digits.join("").match(/.{9}/g))).toEqual([[
    "836915274", "957642183", "412738956", "368294715", "529371468", "741586329", "174863592", "283159647", "695427831",
  ]]);
});
