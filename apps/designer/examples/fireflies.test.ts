import { expect, it } from "vitest";
import { keyOf } from "../src/document/design";
import { Board } from "../src/testing/boards";
import { example } from "../src/testing/pictures";
import { different, solve } from "../src/testing/solving";

it("has one arrangement of fireflies that lights the two yellow clues", () => {
  const board = new Board(example("fireflies"));
  const places = [0, 1, 2, 3];
  const lit = (columns: readonly number[]) => board.cells.filter((_, i) => {
    const row = Math.floor(i / 4), column = i % 4;
    return Math.abs(column - columns[row]!) === 1 || columns[row - 1] === column || columns[row + 1] === column;
  });
  const start = board.document.marks("start");
  const clues = board.cells.filter((cell) => start.has(keyOf("fill", cell)));
  expect(clues).toHaveLength(2);
  expect(board.texts()).toHaveLength(1);
  // One choice of column in each row. Count the answers using only what is on the starting sheet.
  const solutions = solve(4, places, [different(places)], (columns) =>
    board.texts().every(([i, value]) => value === "★" && columns[Math.floor(i / 4)] === i % 4)
    && clues.every((cell) => lit(columns).includes(cell)));
  expect(solutions).toHaveLength(1);
  const columns = solutions[0]!;
  const stars = columns.map((x, y) => [4 * y + x, "★"]);
  expect([...board.texts(), ...board.texts("end")].sort(([a], [b]) => a - b)).toEqual(stars);
  const expected = lit(columns).filter((cell) => !clues.includes(cell)).map((cell) => keyOf("fill", cell));
  expect(board.marks("fill", "end").map(([key]) => key).sort()).toEqual(expected.sort());
  for (const drawing of ["start", "end"] as const) {
    for (const [, mark] of board.marks("fill", drawing)) expect(mark.look).toEqual({ paint: "#ffcf52" });
  }
});
