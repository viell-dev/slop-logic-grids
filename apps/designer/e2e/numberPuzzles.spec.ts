/**
 * The proof puzzles of the plan that are answered with digits or other characters, drawn from New with their solution in
 * End. Each is kept in `examples/`, with a script beside it that finds its one solution and compares End with it.
 */
import type { Point } from "../src/geometry/names";
import { expect, test } from "./designer";
import { Hand } from "./hand";

const centre = (x: number, y: number): Point => [x + 0.5, y + 0.5];

test("a binary strip: zeros are digits as any other, and small candidates stand beside an entry", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 8, 4));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  await hand.key("1");
  for (const [x, y, digit] of [[0, 0, "0"], [3, 0, "0"], [6, 0, "1"], [0, 2, "0"], [1, 2, "1"], [1, 3, "1"], [7, 3, "1"]] as const) {
    await hand.click(centre(x, y));
    await hand.key(digit);
  }
  await hand.key("Escape");
  // Both digits, small in the upper left corner of a cell where either can still go.
  await hand.key("3");
  for (const [x, y] of [[4, 0], [5, 0]] as const) {
    await hand.finer([x + 0.2, y + 0.2]);
    await hand.type("01");
  }
  await hand.key("Escape");
  await hand.answer([".01.10.1", "10110100", "..010110", "1.00100."]);
  await hand.finishes("binary-strip");
});

test("a Latin square of symbols: a row of unusual characters is pasted, taken back with one undo and pasted again", async ({ designer, page }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 4, 4));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  await hand.fill(hand.panel.getByLabel("Heavier every"), "2");
  await hand.key("Enter");
  // These four are one character each, though a computer keeps them as two. Letter goes on from cell to cell.
  const [air, fire, earth, water] = ["🜁", "🜂", "🜃", "🜄"];
  await hand.toolset("Basics");
  await hand.key("2");
  await hand.click(centre(0, 0));
  await hand.paste(air + fire + earth + water);
  await hand.key("Escape");
  await hand.key("Control+z");
  await designer.expectMarks([]);
  await hand.click(centre(0, 0));
  await hand.paste(air + fire + earth + water);
  for (const [x, y, symbol] of [[0, 2, fire], [2, 3, water]] as const) {
    await hand.click(centre(x, y));
    await hand.paste(symbol);
  }
  await hand.key("Escape");
  // Answer digit takes any character.
  await hand.key("x");
  await hand.toolset("Number grids");
  await hand.key("2");
  await hand.press(hand.panel.getByLabel("Continue in the next place"));
  for (const [x, y, symbols] of [[0, 1, water + earth + fire + air], [1, 2, water + air + earth], [0, 3, earth + air], [3, 3, fire]] as const) {
    await hand.click(centre(x, y));
    await hand.paste(symbols);
  }
  await hand.key("Escape");
  await expect(page.locator("footer strong")).toHaveText("End");
  await hand.finishes("four-elements");
});

test("a skyline: clues on all four sides keep their slots when the grid gets another row", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create(async (dialog) => {
    await hand.size(dialog, 5, 4);
    for (const side of ["Columns, top", "Columns, bottom", "Rows, left", "Rows, right"]) await hand.press(dialog.getByLabel(side));
    await hand.fill(dialog.getByLabel("Slots on a line"), "1");
  });
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  await hand.key("1");
  for (const [at, digit] of [[[4.5, -0.6], "2"], [[1.5, 4.6], "3"], [[2.5, 4.6], "3"], [[-0.6, 3.5], "2"], [[5.6, 2.5], "5"]] as [Point, string][]) {
    await hand.click(at);
    await hand.key(digit);
  }
  await hand.key("Escape");
  // One more row. The clues below the grid go down with its last row, each in its column, and the empty slots stay empty.
  await hand.key("g");
  await hand.drag([2.5, 4.2], [2.5, 5.2]);
  await expect(hand.panel).toContainText("5 rows × 5 columns");
  await hand.answer(["25413", "31542", "54321", "42135", "13254"]);
  await hand.finishes("skyline");
});

test("inequalities across gutters: two gaps of different size, and no digit in a gap", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 5, 5));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  for (const [lines, after, size] of [["columns", "2", "0.5"], ["rows", "3", "0.75"]] as const) {
    await hand.act(() => hand.panel.getByLabel("Lines of the new gap").selectOption({ label: lines }));
    await hand.fill(hand.panel.getByLabel("After line"), after);
    await hand.press(hand.panel.getByRole("button", { name: "Open" }));
    await hand.fill(hand.panel.getByLabel(`Gap between ${lines} ${after} and ${Number(after) + 1}, in cells`), size);
    await hand.key("Enter");
  }
  const right = (x: number) => x + (x > 1 ? 0.5 : 0);
  const down = (y: number) => y + (y > 2 ? 0.75 : 0);
  const at = (x: number, y: number): Point => [right(x) + 0.5, down(y) + 0.5];
  // Each sign points to the smaller digit, as the click stands a little nearer to it.
  await hand.key("0");
  for (const [smaller, larger] of [
    [[1, 1], [0, 1]], [[2, 2], [1, 2]], [[2, 3], [1, 3]], [[1, 4], [2, 4]], [[3, 4], [4, 4]],
    [[3, 1], [3, 0]], [[0, 1], [0, 2]], [[3, 2], [3, 1]], [[0, 2], [0, 3]], [[1, 3], [1, 2]], [[0, 3], [0, 4]],
  ] as [Point, Point][]) {
    const [[a, b], [c, d]] = [at(...smaller), at(...larger)];
    await hand.click([a + (c - a) * 0.45, b + (d - b) * 0.45]);
  }
  await hand.answer(["15342", "21534", "34125", "43251", "52413"], { at });
  await hand.finishes("gutter-inequalities");
});

test("cages of two styles that cross, and a total that moves while its cage stays", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 5, 5));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  // Two dashed cages with sums, then two with a solid line and products. Each total waits for its digits after the drag.
  await hand.key("5");
  await hand.drag(centre(1, 3), centre(2, 3), centre(2, 4), centre(1, 4));
  await hand.type("10");
  await hand.drag(centre(3, 1), centre(3, 3));
  await hand.type("12 Enter");
  await hand.press(hand.panel.getByText("Line", { exact: true }));
  await hand.press(hand.ink("Red"));
  await hand.drag(centre(3, 2), centre(4, 2), centre(4, 3));
  await hand.type("45");
  await hand.drag(centre(2, 3), centre(3, 3), centre(3, 4), centre(4, 4));
  await hand.type("40 Enter");
  // Two totals stand in the crossing. One goes a cell to the right, and its cage stays where it is.
  await hand.key("v");
  const before = await designer.marks();
  await hand.drag([3.2, 2.2], [4.2, 2.2]);
  await hand.key("Escape");
  expect((await designer.marks()).filter((key) => key.startsWith("area"))).toEqual(before.filter((key) => key.startsWith("area")));
  await hand.answer(["53421", "15342", "24135", "41253", "32514"]);
  await hand.finishes("two-cage-styles");
});

test("a shaded Latin square: a stroke is backed up, and a cell takes another colour", async ({ designer, page }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 5, 5));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  const colour = (name: string) => page.locator("fieldset", { hasText: "Colour" }).getByRole("button", { name, exact: true });
  await hand.key("f");
  await hand.press(colour("Sand"));
  // Two cells too far and back again, which takes their sand away as long as the button is held.
  await hand.drag(centre(3, 2), centre(4, 2), centre(4, 3), centre(4, 2), centre(3, 2));
  for (const [x, y] of [[0, 0], [2, 0], [1, 1]] as const) await hand.click(centre(x, y));
  // One of them was to be teal. Teal replaces the sand there.
  await hand.press(colour("Teal"));
  for (const [x, y] of [[1, 1], [4, 2], [2, 3]] as const) await hand.click(centre(x, y));
  await hand.key("1");
  for (const [x, y, digit] of [[0, 1, "2"], [1, 2, "5"], [0, 4, "3"], [3, 4, "1"]] as const) {
    await hand.click(centre(x, y));
    await hand.key(digit);
  }
  await hand.key("Escape");
  // In Auto, as Given digit has it, each answer takes the ink that shows on its cell.
  await hand.answer(["13524", ".4351", "4.132", "51243", ".24.5"], { tool: "Given digit" });
  await hand.finishes("shaded-latin-square");
});

test("diagonal sums: dark cells cut in two with a total in each piece, which are edited one at a time", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 6, 5));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  // Dark cells, as a staircase from the left and in the lower right corner.
  await hand.ready("Dark cell");
  await hand.drag(centre(0, 0), centre(5, 0));
  await hand.drag(centre(0, 1), centre(3, 1));
  await hand.drag(centre(0, 2), centre(2, 2));
  await hand.drag(centre(0, 3), centre(0, 4));
  await hand.drag(centre(4, 4), centre(5, 4));
  // One trace cuts all the cells that it crosses from corner to corner.
  await hand.key("b");
  await hand.finer([4, 0], [5, 1]);
  await hand.finer([5, 0], [6, 1]);
  await hand.finer([3, 1], [4, 2]);
  for (const [x, y] of [[1, 2], [2, 2], [0, 3], [0, 4]] as const) await hand.finer([x, y], [x + 1, y + 1]);
  // Above the cut stands the sum of the row, below it that of the column.
  await hand.key("3");
  const above = (x: number, y: number): Point => [x + 0.67, y + 0.33];
  const below = (x: number, y: number): Point => [x + 0.33, y + 0.67];
  for (const [at, total] of [
    [below(4, 0), "7"], [below(5, 0), "10"], [above(3, 1), "10"], [below(3, 1), "12"], [below(1, 2), "13"], [above(2, 2), "8"], [below(2, 2), "4"],
    [above(0, 3), "20"], [above(0, 4), "17"],
  ] as const) {
    await hand.click(at);
    await hand.type(total);
  }
  // The total below one cut was mistyped. It is corrected, and the one above the same cut stays as it is.
  await hand.click(below(3, 1));
  await hand.type("Backspace Backspace 21 Escape");
  await hand.answer(["", "....46", "...413", ".63821", ".719"]);
  await hand.finishes("diagonal-sums");
});

test("a crowded board: five marks on one side, ringed numbers on corners, totals on every side and a pill", async ({ designer, page }) => {
  const hand = new Hand(designer);
  await hand.create(async (dialog) => {
    await hand.size(dialog, 5, 5);
    for (const side of ["Columns, top", "Columns, bottom", "Rows, left", "Rows, right"]) await hand.press(dialog.getByLabel(side));
    await hand.fill(dialog.getByLabel("Slots on a line"), "1");
  });
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  // The side between the third and the fourth cell of the middle row gets a thermometer across it, a cage that ends at it, a
  // wall, a greater-than sign and a dot.
  await hand.key("6");
  await hand.drag(centre(2, 2), centre(4, 2));
  await hand.key("5");
  await hand.drag(centre(1, 2), centre(2, 2), centre(2, 3));
  await hand.type("6 Enter");
  await hand.key("4");
  await hand.drag([3, 2], [3, 3]);
  await hand.key("0");
  await hand.click([2.9, 2.5]);
  await hand.key("9");
  await hand.click([3, 2.5]);
  // A pill is a round area, here without dashes and a total.
  await hand.key("a");
  await hand.press(hand.panel.getByText("Line", { exact: true }));
  await hand.press(hand.panel.getByLabel("Round corners"));
  await hand.press(hand.panel.getByLabel("Label"));
  await hand.drag(centre(3, 4), centre(4, 4));
  await hand.ready("Ringed number");
  for (const [at, total] of [[[1, 2], "13"], [[3, 4], "11"]] as const) {
    await hand.click([...at]);
    await hand.type(total);
  }
  await hand.ready("Given digit");
  for (const [at, total] of [[[-0.6, 3.5], "6"], [[5.6, 3.5], "8"], [[2.5, -0.6], "8"], [[1.5, 5.6], "7"]] as const) {
    await hand.click([...at]);
    await hand.type(total);
  }
  await hand.key("Escape");
  await expect(page.locator("footer strong")).toHaveText("Start");
  await hand.answer(["21534", "54321", "13245", "42153", "35412"]);
  await hand.finishes("crowded-board");
});
