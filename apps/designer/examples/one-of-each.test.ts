import { expect, it } from "vitest";
import type { Proof } from "@logic-grids/engine";
import type { AreaMark, LineMark, SymbolMark, TextMark } from "../src/document/design";
import { Board, proofOf } from "../src/testing/boards";
import { engine, withEngine } from "../src/testing/engine";
import { meaningOf } from "../src/testing/meaning";
import { example } from "../src/testing/pictures";
import { different, linesOf, pair, total } from "../src/testing/solving";

const design = example("one-of-each");

it("has one solution, which End shows", () => {
  const board = new Board(design);
  const { lattice } = design.fields.get("g1")!;
  const stops = board.marks<LineMark>("line").flatMap(([, { runs }]) => runs[0]!.map((cell) => board.at(cell)));
  const thermometer = stops.slice(1).map((cell, i) => pair<number>(stops[i]!, cell, (a, b) => a < b));
  const cages = board.marks<AreaMark>("area").map(([, { cells }]) => total(cells.map((cell) => board.at(cell)), Number(board.text(`${cells[0]}#0`))));
  const texts = board.marks<TextMark>("text").map(([key, { text }]) => [key.slice("text|".length), Number(text)] as const);
  const rings = texts.filter(([place]) => place.startsWith("g1/v:")).map(([place, sum]) => total(lattice.cells(place).map((cell) => board.at(cell)), sum));
  const given = texts.filter(([place]) => /f:\d,\d$/.test(place)).map(([place, digit]) => total([board.at(place)], digit));
  const signs = board.sides<SymbolMark>("symbol").map(({ mark, cells: [a, b] }) => (
    mark.look.shape === "dot" ? pair<number>(a, b, (one, other) => one === 2 * other || other === 2 * one)
    // One points to the right, and the other one up.
    : pair<number>(a, b, (one, other) => (mark.turn === 90 ? one > other : one < other))
  ));
  expect([thermometer, cages, rings, given, signs].map(({ length }) => length)).toEqual([3, 3, 1, 2, 4]);
  expect(proofOf(36, [1, 2, 3, 4, 5, 6], linesOf(6, 6).map(different), [...thermometer, ...cages, ...rings, ...given, ...signs]).solutions).toEqual([board.solution()]);
});

it.runIf(withEngine)("has rules with which the engine finds the same", () => {
  const { puzzle, entered: { layers } } = meaningOf(design);
  const { rules } = design.meaning;
  const { verdict, answers } = engine.prove(puzzle.file(rules), { ms: 20_000 }) as Proof;
  expect(verdict).toBe("one");
  const [digits] = layers;
  expect([...puzzle.values(answers[0]!)[0]!].sort()).toEqual([...digits!.printed, ...digits!.end].sort());
});
