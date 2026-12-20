import { expect, it } from "vitest";
import type { Key, LineMark, TextMark } from "../src/document/design";
import { gridOf } from "../src/geometry/names";
import { example } from "../src/testing/pictures";

const SIDE = 4;
type Numbers = readonly number[];

/** Every way to fill a grid so that no row and no column holds a number twice, by row from the top. */
function squares(filled: Numbers = []): Numbers[] {
  if (filled.length === SIDE * SIDE) return [filled];
  const [column, row] = [filled.length % SIDE, Math.floor(filled.length / SIDE)];
  return [1, 2, 3, 4]
    .filter((number) => !filled.some((other, i) => other === number && (i % SIDE === column || Math.floor(i / SIDE) === row)))
    .flatMap((number) => squares([...filled, number]));
}

it("has one solution, which End shows, and needs every given and every line", () => {
  const document = example("two-grids");
  const cells = (grid: string) => [...document.fields.get(grid)!.cells].sort((a, b) => {
    const [from, to] = [a, b].map((cell) => document.fields.get(grid)!.lattice.position(cell));
    return from!.line - to!.line || from!.at - to!.at;
  });
  const places = ["g1", "g2"].map(cells);
  type Clue = { grid: number; at: number; number: number } | { from: number; to: number };
  const clues = [...document.marks("start")].map(([key, mark]): Clue => {
    if (key.startsWith("line|")) {
      const [small, large] = (mark as LineMark).runs[0]!;
      return { from: places[0]!.indexOf(large!), to: places[1]!.indexOf(small!) };
    }
    const cell = key.slice("text|".length);
    const grid = gridOf(cell) === "g1" ? 0 : 1;
    return { grid, at: places[grid]!.indexOf(cell), number: Number((mark as TextMark).text) };
  });
  expect(clues).toHaveLength(9);

  const all = squares();
  const solve = (given: readonly Clue[]) => {
    const [first, second] = [0, 1].map((grid) => all.filter((square) => given.every((clue) => !("grid" in clue) || clue.grid !== grid || square[clue.at] === clue.number)));
    const joins = given.flatMap((clue) => ("from" in clue ? [clue] : []));
    return first!.flatMap((a) => second!.filter((b) => joins.every(({ from, to }) => a[from] === b[to])).map((b) => [a, b].map((square) => square.join("").match(/..../g))));
  };
  const digit = (cell: string) => (["start", "end"] as const).map((drawing) => (document.get(drawing, `text|${cell}` as Key) as TextMark | undefined)?.text ?? "").join("");
  expect(solve(clues)).toEqual([places.map((cells) => cells.map(digit).join("").match(/..../g))]);
  for (const clue of clues) expect(solve(clues.filter((other) => other !== clue)).length, JSON.stringify(clue)).toBeGreaterThan(1);
});
