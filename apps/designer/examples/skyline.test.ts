import { expect, it } from "vitest";
import { Board } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { pair, solve } from "../src/testing/solving";

const SIZE = 5;
type Row = readonly number[];
const orders = (left: Row): Row[] => (left.length ? left.flatMap((one) => orders(left.filter((other) => other !== one)).map((rest) => [one, ...rest])) : [[]]);
/** How many buildings show from the first one's side, where a higher one hides those behind it. */
const seen = (heights: Row): number => heights.filter((height, i) => heights.slice(0, i).every((before) => before < height)).length;

it("has one solution, which End shows, and needs each of its five clues", () => {
  const board = new Board(example("skyline"));
  const lines = [0, 1, 2, 3, 4];
  const clues = (["top", "bottom", "left", "right"] as const).flatMap((side) => lines.flatMap((line) => {
    const count = board.beside(side, line);
    return count === undefined ? [] : [{ side, line, count }];
  }));
  expect(clues).toHaveLength(5);
  // Solved by rows, each one of the orders of five heights.
  const rows = orders([1, 2, 3, 4, 5]);
  const columns = lines.flatMap((a) => lines.slice(a + 1).map((b) => pair<Row>(a, b, (one, other) => one.every((height, i) => height !== other[i]))));
  const view = (heights: readonly Row[], { side, line }: (typeof clues)[number]): number => {
    const along = side === "left" || side === "right" ? heights[line]! : heights.map((row) => row[line]!);
    return seen(side === "right" || side === "bottom" ? along.toReversed() : along);
  };
  const solutions = (some: typeof clues) => solve(SIZE, rows, columns, (heights) => some.every((clue) => view(heights, clue) === clue.count));
  expect(solutions(clues).map((heights) => heights.flat().map(String))).toEqual([board.solution()]);
  for (const clue of clues) expect(solutions(clues.filter((other) => other !== clue)), JSON.stringify(clue)).toHaveLength(2);
});
