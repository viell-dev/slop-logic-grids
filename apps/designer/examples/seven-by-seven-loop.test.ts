import { expect, it } from "vitest";
import { keyOf } from "../src/document/design";
import { sidesOf } from "../src/geometry/shape";
import { Board } from "../src/testing/boards";
import { isOneLoop, passesOnce } from "../src/testing/loops";
import { example } from "../src/testing/pictures";
import type { Rule } from "../src/testing/solving";

it("needs only the counts at numbers and dots to settle all 112 sides without guessing", () => {
  const board = new Board(example("seven-by-seven-loop"));
  const { lattice } = board.document.fields.list[0]!;
  const sides = [...new Set(board.cells.flatMap((cell) => sidesOf(lattice, cell)))];
  const edges = sides.map((side) => lattice.ends(side));
  const rules: Rule<number>[] = passesOnce(edges);
  for (const [index, text] of board.texts()) {
    rules.push({
      cells: sidesOf(lattice, board.cells[index]!).map((side) => sides.indexOf(side)),
      holds: (values) => {
        const used = values.filter((value) => value === 1).length;
        return used <= Number(text) && used + values.filter((value) => value === undefined).length >= Number(text);
      },
    });
  }
  expect(sides).toHaveLength(112);
  const known = new Map<number, number>();
  for (let before = -1; before < known.size;) {
    before = known.size;
    for (const { cells, holds } of rules) for (const side of cells) {
      if (known.has(side)) continue;
      const left = [0, 1].filter((n) => holds(cells.map((i) => i === side ? n : known.get(i))));
      if (left.length === 1) known.set(side, left[0]!);
    }
  }
  expect(known.size).toBe(sides.length);
  const answer = sides.map((_, i) => known.get(i)!);
  expect(rules.every(({ cells, holds }) => holds(cells.map((i) => answer[i])))).toBe(true);
  expect(isOneLoop(edges)(answer)).toBe(true);
  expect(sides.filter((_, i) => answer[i]).map((side) => keyOf("border", side)).sort())
    .toEqual([...board.document.marks("end").keys()].sort());
});
