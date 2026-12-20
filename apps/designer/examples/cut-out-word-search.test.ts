import { expect, it } from "vitest";
import type { LineMark, TextMark } from "../src/document/design";
import { Board } from "../src/testing/boards";
import { example } from "../src/testing/pictures";

it("holds each word of its list once, End has a line of its own for each, and the other letters say something", () => {
  const board = new Board(example("cut-out-word-search"));
  expect(board.cells).toHaveLength(27);
  const letters = new Map(board.texts().map(([cell, letter]) => [board.cells[cell]!, letter]));
  expect(letters.size).toBe(27);
  // The list stands beside the grid and belongs to no cell.
  const words = board.marks<TextMark>("text").filter(([, { at }]) => at).map(([, { text }]) => text);
  expect(words).toEqual(["DUNE", "REEF", "TIDE"]);
  const ways = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy] as const)).filter(([dx, dy]) => dx || dy);
  const found = words.map((word) => board.cells.flatMap((cell) => {
    const [x, y] = cell.slice("g1/f:".length).split(",").map(Number) as [number, number];
    return ways.map(([dx, dy]) => [...word].map((_, i) => `g1/f:${x + dx * i},${y + dy * i}`)).filter((way) => way.every((one, i) => letters.get(one) === word[i]));
  }));
  expect(found.map((places) => places.length)).toEqual([1, 1, 1]);
  const lines = board.marks<LineMark>("line", "end");
  expect(lines.every(([, { look, runs }]) => look.apart && runs.length === 1)).toBe(true);
  const drawn = lines.map(([, { runs }]) => [...runs[0]!].sort().join(" "));
  expect(drawn.sort()).toEqual(found.map(([way]) => [...way!].sort().join(" ")).sort());
  const used = found.flat(2);
  expect(used.length - new Set(used).size).toBe(2);
  expect(board.cells.filter((cell) => !used.includes(cell)).map((cell) => letters.get(cell)).join("")).toBe("THESEAISCALMTODAY");
});
