import { expect, it } from "vitest";
import type { AreaMark, BorderMark, LineMark, SymbolMark, TextMark } from "../src/document/design";
import { Board, proofOf } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { different, linesOf, pair, total, type Rule } from "../src/testing/solving";

it("has one solution, which End shows, with five sorts of clues on one side", () => {
  const board = new Board(example("crowded-board"));
  const { lattice } = board.document.fields.get("g1")!;
  const lines = linesOf(5, 5);
  const stops = board.marks<LineMark>("line").flatMap(([, { runs }]) => runs[0]!.map((cell) => board.at(cell)));
  const thermometer = stops.slice(1).map((cell, i) => pair<number>(stops[i]!, cell, (a, b) => a < b));
  const [[, cage], [, pill]] = board.marks<AreaMark>("area") as [[string, AreaMark], [string, AreaMark]];
  expect([cage.look.outline, pill.look.round]).toEqual(["dashes", true]);
  const inCage = cage.cells.map((cell) => board.at(cell));
  const [one, other] = pill.cells.map((cell) => board.at(cell)) as [number, number];
  const [wall] = board.sides<BorderMark>("border");
  const symbols = board.sides<SymbolMark>("symbol");
  const sign = symbols.find(({ mark }) => mark.look.shape === "chevron")!;
  const dot = symbols.find(({ mark }) => mark.look.shape === "dot")!;
  // All of these meet on one side: the cage has only the cell on its left, and the thermometer goes across.
  const [left, right] = wall!.cells;
  expect([sign.cells, dot.cells, stops.slice(0, 2)]).toEqual([[left, right], [left, right], [left, right]]);
  expect([inCage.includes(left), inCage.includes(right), sign.mark.turn]).toEqual([true, false, 270]);
  const rings = board.marks<TextMark>("text").filter(([key]) => key.startsWith("text|g1/v:")).map(([key, { text }]) =>
    total(lattice.cells(key.slice("text|".length)).map((cell) => board.at(cell)), Number(text)));
  expect(rings).toHaveLength(2);
  const outside = (["left", "right", "top", "bottom"] as const).map((side): Rule<number> => {
    const line = [0, 1, 2, 3, 4].find((each) => board.beside(side, each) !== undefined)!;
    const cells = lines[side === "left" || side === "right" ? line : 5 + line]!;
    return total(side === "left" || side === "top" ? cells.slice(0, 2) : cells.slice(-2), board.beside(side, line)!);
  });
  const clues = [
    ...thermometer, ...rings, ...outside,
    total(inCage, Number(board.text(`${cage.cells[0]}#0`))),
    pair<number>(one, other, (a, b) => Math.abs(a - b) === 1),
    pair<number>(left, right, (a, b) => Math.abs(a - b) > 1),
    pair<number>(left, right, (a, b) => a < b),
    pair<number>(left, right, (a, b) => b === 2 * a || a === 2 * b),
  ];
  expect(proofOf(25, [1, 2, 3, 4, 5], lines.map(different), clues).solutions).toEqual([board.solution()]);
});
