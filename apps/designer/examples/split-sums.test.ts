import { expect, it } from "vitest";
import { Board } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { solveSums, sumsOf } from "../src/testing/sums";

it("has fourteen dark cells, nine cuts, thirteen totals and one solution", () => {
  const board = new Board(example("split-sums"));
  const read = sumsOf(board);
  // A cut goes from corner to corner in two halves.
  expect([read.dark.length, board.marks("border").length / 2, read.sums.length]).toEqual([14, 9, 13]);
  expect(solveSums(read)).toEqual(["75489136289"]);
});
