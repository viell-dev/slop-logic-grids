import { expect, it } from "vitest";
import { Board } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { solveSums, sumsOf } from "../src/testing/sums";

it("has two totals in two of its cut cells, and one solution, which End shows", () => {
  const board = new Board(example("diagonal-sums"));
  const read = sumsOf(board);
  const twice = board.cells.filter((cell) => [0, 4].every((first) => board.text(`${cell.replace("f:", "p:")},${first}-${first + 3}`) !== undefined));
  expect(twice).toEqual(["g1/f:3,1", "g1/f:2,2"]);
  const answers = board.texts("end");
  expect(answers.map(([cell]) => cell)).toEqual(read.white);
  expect(solveSums(read)).toEqual([answers.map(([, digit]) => digit).join("")]);
});
