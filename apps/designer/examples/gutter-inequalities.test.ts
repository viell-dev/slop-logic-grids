import { expect, it } from "vitest";
import type { SymbolMark } from "../src/document/design";
import { Board, proofOf } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { different, linesOf, pair } from "../src/testing/solving";

it("has one solution, which End shows, and needs each of its eleven signs", () => {
  const board = new Board(example("gutter-inequalities"));
  const signs = board.sides<SymbolMark>("symbol");
  // A sign points to the smaller digit: up or to the left to the first cell, down or to the right to the second.
  const clues = signs.map(({ cells: [first, second], mark: { turn = 0 } }) => pair<number>(first, second, (a, b) => (turn === 0 || turn === 270 ? a < b : a > b)));
  expect(proofOf(25, [1, 2, 3, 4, 5], linesOf(5, 5).map(different), clues)).toEqual({ solutions: [board.solution()], spare: 0 });
  // Signs stand in both gaps, each pointing either way, and the gaps differ in size.
  const { gaps } = board.document.fields.get("g1")!.grid;
  expect(gaps).toEqual([{ axis: "x", before: 3, size: 0.75 }, { axis: "y", before: 2, size: 0.5 }]);
  const turns = (way: "x" | "y", across: (cell: number) => boolean) => new Set(signs.filter((sign) => sign.way === way && across(sign.cells[0])).map(({ mark }) => mark.turn ?? 0));
  expect(turns("x", (cell) => cell % 5 === 1)).toEqual(new Set([90, 270]));
  expect(turns("y", (cell) => Math.floor(cell / 5) === 2)).toEqual(new Set([0, 180]));
});
