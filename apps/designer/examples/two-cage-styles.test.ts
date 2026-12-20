import { expect, it } from "vitest";
import type { AreaMark, TextMark } from "../src/document/design";
import { Board, proofOf } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { different, linesOf, total, type Rule } from "../src/testing/solving";

const product = (cells: readonly number[], of: number): Rule<number> => ({
  cells,
  holds: (values) => {
    const now = values.reduce<number>((all, value) => all * (value ?? 1), 1);
    return values.includes(undefined) ? of % now === 0 : now === of;
  },
});

it("has one solution, which End shows, and needs all four cages, of which those of two styles cross", () => {
  const board = new Board(example("two-cage-styles"));
  const labels = board.marks<TextMark>("text").map(([key, { text, look }]) => ({ cell: board.at(key.slice("text|".length, key.indexOf("#"))), of: Number(text), ink: look.ink }));
  const cages = board.marks<AreaMark>("area").map(([, { cells, look }]) => {
    const own = cells.map((cell) => board.at(cell));
    // A total has the ink of its cage, as another cage can have a cell there too.
    const { of } = labels.find(({ cell, ink }) => own.includes(cell) && ink === look.ink)!;
    return { cells: own, dashed: look.outline === "dashes", of };
  });
  expect(cages.map(({ dashed, of }) => `${dashed ? "+" : "×"}${of}`).sort()).toEqual(["+10", "+12", "×40", "×45"]);
  const crossings = cages.flatMap((one) => cages.filter((other) => one.dashed && !other.dashed && one.cells.some((cell) => other.cells.includes(cell))));
  expect(crossings).toHaveLength(3);
  const clues = cages.map(({ cells, dashed, of }) => (dashed ? total : product)(cells, of));
  expect(proofOf(25, [1, 2, 3, 4, 5], linesOf(5, 5).map(different), clues)).toEqual({ solutions: [board.solution()], spare: 0 });
});
