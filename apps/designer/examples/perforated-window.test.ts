import { expect, it } from "vitest";
import type { SymbolMark } from "../src/document/design";
import { sidesOf } from "../src/geometry/shape";
import { Board } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { pair, solve, type Rule } from "../src/testing/solving";

type Spot = readonly [x: number, y: number];
const spotOf = (cell: string): Spot => cell.slice("g1/f:".length).split(",").map(Number) as [number, number];
/** A name for a shape that is the same however it is turned or turned over. */
function shapeOf(cells: readonly Spot[]): string {
  const turned = [0, 1, 2, 3, 4, 5, 6, 7].map((way) => {
    const spots = cells.map(([x, y]) => (way & 4 ? [y, x] : [x, y]) as Spot).map(([x, y]) => [way & 1 ? -x : x, way & 2 ? -y : y] as Spot);
    const [left, top] = [0, 1].map((axis) => Math.min(...spots.map((spot) => spot[axis]!))) as [number, number];
    return spots.map(([x, y]) => `${x - left},${y - top}`).sort().join(" ");
  });
  return turned.sort()[0]!;
}

it("falls into pieces of four cells in one way, which End shows, with walls, diamonds and block shapes as its clues", () => {
  const board = new Board(example("perforated-window"));
  const { lattice } = board.document.fields.get("g1")!;
  const symbols = board.marks<SymbolMark>("symbol");
  const shapes = new Map(symbols.flatMap(([key, { look: { shape } }]) => (typeof shape === "object" && "cells" in shape ? [[board.at(key.slice("symbol|".length)), shapeOf(shape.cells)]] : [])));
  const walls = board.sides("border");
  const diamonds = board.sides<SymbolMark>("symbol").map(({ cells, mark }) => ({ cells, same: !mark.look.open }));
  expect([board.cells.length, shapes.size, diamonds.map(({ cells }) => String(cells)).sort()]).toEqual([36, 3, walls.map(({ cells }) => String(cells)).sort()]);

  // Every piece of four cells, grown cell by cell.
  const beside = board.cells.map((cell) => sidesOf(lattice, cell).flatMap((side) => lattice.beside(side)).filter((other) => other !== cell && board.cells.includes(other)).map((other) => board.at(other)));
  let pieces = board.cells.map((_, cell) => [cell]);
  for (let size = 1; size < 4; size++) {
    const grown = pieces.flatMap((piece) => piece.flatMap((cell) => beside[cell]!).filter((cell) => !piece.includes(cell)).map((cell) => [...piece, cell].sort((a, b) => a - b)));
    pieces = [...new Map(grown.map((piece) => [String(piece), piece])).values()];
  }
  const named = new Map(pieces.map((piece) => [piece, shapeOf(piece.map((cell) => spotOf(board.cells[cell]!)))]));
  const fits = pieces.filter((piece) => {
    const shown = piece.filter((cell) => shapes.has(cell));
    return shown.length < 2 && shown.every((cell) => shapes.get(cell) === named.get(piece)) && !walls.some(({ cells }) => cells.every((cell) => piece.includes(cell)));
  });
  // Each cell holds the piece that it belongs to.
  const own = board.cells.map((_, cell): Rule<number[]> => ({ cells: [cell], holds: ([piece]) => piece === undefined || piece.includes(cell) }));
  const together = board.cells.flatMap((_, a) => board.cells.slice(a + 1).map((_, i) =>
    pair<number[]>(a, a + 1 + i, (one, other) => one === other || !one.some((cell) => other.includes(cell)))));
  const alike = diamonds.map(({ cells: [a, b], same }) => pair<number[]>(a, b, (one, other) => (named.get(one) === named.get(other)) === same));
  const solutions = solve(board.cells.length, fits, [...own, ...together, ...alike]);
  expect(solutions).toHaveLength(1);
  const [solution] = solutions;
  const between = board.cells.flatMap((_, cell) => beside[cell]!.filter((other) => other > cell && solution![cell] !== solution![other]).map((other) => `${cell},${other}`));
  expect([...walls, ...board.sides("border", "end")].map(({ cells }) => String(cells)).sort()).toEqual(between.sort());
});
