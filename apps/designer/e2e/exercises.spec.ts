/**
 * The exercises of the plan, drawn from New with ideal aim. The finished drawing is kept in `examples/`, so that the
 * count can be repeated and the drawing opened.
 */
import type { Point } from "../src/geometry/names";
import { test } from "./designer";
import { Hand } from "./hand";

test("the layered 5 × 5 takes at most 100 actions from New", async ({ designer, page }) => {
  const hand = new Hand(designer);
  await hand.create(async (dialog) => {
    await hand.size(dialog, 5, 5);
    for (const side of ["Columns, top", "Rows, left"]) await hand.press(dialog.getByLabel(side));
  });

  // Four cages with their totals, from Number grids. The total waits for its digits after each drag.
  await hand.key("5");
  for (const [cells, total] of [
    [[[0.5, 0.5], [1.5, 0.5]], "3"],
    [[[3.5, 0.5], [4.5, 0.5], [4.5, 1.5]], "15"],
    [[[0.5, 3.5], [0.5, 4.5], [1.5, 4.5]], "11"],
    [[[3.5, 4.5], [4.5, 4.5], [4.5, 3.5]], "8"],
  ] as [Point[], string][]) {
    await hand.drag(...cells);
    await hand.type(total);
  }
  await hand.key("Enter");
  // A bent line with Line as it starts, then two thermometers beside it. A ready-made tool sets every setting of its
  // rail tool, so Line keeps the thermometers' look after them.
  await hand.key("l");
  await hand.drag([0.5, 1.5], [0.5, 2.5], [1.5, 2.5]);
  await hand.key("6");
  await hand.drag([1.5, 1.5], [2.5, 1.5], [3.5, 1.5]);
  await hand.drag([1.5, 3.5], [2.5, 3.5], [3.5, 3.5]);
  // A grey cell, and a chevron on each of its sides that points away from it, as the click beside the side aims.
  await hand.key("f");
  await hand.press(page.locator("fieldset", { hasText: "Colour" }).getByRole("button", { name: "Grey", exact: true }));
  await hand.click([2.5, 2.5]);
  await hand.key("0");
  for (const point of [[2.5, 1.9], [3.1, 2.5], [2.5, 3.1], [1.9, 2.5]] as Point[]) await hand.click(point);
  // Four dots on sides, two white and two black.
  await hand.key("8");
  await hand.click([4.5, 2]);
  await hand.click([0.5, 1]);
  await hand.key("9");
  await hand.click([1, 0.5]);
  await hand.click([3.5, 4]);
  // Four letters on sides, small enough to sit there.
  await hand.key("3");
  for (const [point, letter] of [[[2, 0.5], "X"], [[4, 3.5], "V"], [[0.5, 3], "X"], [[2.5, 4], "V"]] as [Point, string][]) {
    await hand.click(point);
    await hand.type(letter);
  }
  // Three ringed numbers on corners. Taking up a tool writes what was typed.
  await hand.ready("Ringed number");
  for (const [point, number] of [[[4, 1], "4"], [[1, 3], "2"], [[3, 4], "1"]] as [Point, string][]) {
    await hand.click(point);
    await hand.type(number);
  }
  // Five clues on each of two sides. With Continue a drag from one line to the next lets the typing go that way.
  await hand.ready("Given digit");
  await hand.press(hand.panel.getByLabel("Continue in the next place"));
  await hand.drag([0.5, -0.62], [1.5, -0.62]);
  await hand.type("31245");
  await hand.drag([-0.62, 0.5], [-0.62, 1.5]);
  await hand.type("24153");
  await hand.key("Escape");

  await hand.finishes("layered-5x5", 100);
});

test("the perforated grid takes at most 100 actions from New: nine holes, walls with a diamond on each, sixteen small clues", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 10, 9));

  // Ruled, and nine holes in three rows, the middle row a column further on.
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  for (const [x, y] of [[1, 1], [4, 1], [7, 1], [2, 4], [5, 4], [8, 4], [1, 7], [4, 7], [7, 7]] as Point[]) await hand.click([x + 0.5, y + 0.5]);

  // Twelve walls from Number grids, each one or three sides long, so that a side is in the middle of each.
  const walls: [Point, Point][] = [
    [[3, 0], [3, 1]], [[6, 0], [6, 3]], [[9, 1], [10, 1]], [[0, 3], [3, 3]], [[7, 3], [10, 3]], [[4, 3], [4, 4]],
    [[7, 4], [7, 5]], [[0, 6], [1, 6]], [[3, 5], [3, 8]], [[5, 6], [8, 6]], [[9, 6], [9, 9]], [[6, 8], [6, 9]],
  ];
  await hand.key("4");
  for (const wall of walls) await hand.drag(...wall);
  // A diamond on the middle of each wall, from Symbol with its shape chosen once. The wall stops at the diamond.
  await hand.key("s");
  await hand.press(hand.panel.getByRole("button", { name: "diamond", exact: true }));
  for (const [[a, b], [c, d]] of walls) await hand.click([(a + c) / 2, (b + d) / 2]);

  // Sixteen small numbers in cells. Each takes a click and its digit, and Esc ends the typing.
  await hand.key("3");
  const clues: [Point, string][] = [
    [[1, 0], "2"], [[8, 0], "1"], [[0, 2], "3"], [[5, 2], "1"], [[9, 2], "2"], [[3, 3], "1"], [[6, 3], "2"], [[1, 4], "2"],
    [[4, 5], "3"], [[7, 5], "1"], [[9, 5], "2"], [[2, 6], "1"], [[6, 7], "2"], [[0, 8], "1"], [[3, 8], "2"], [[8, 8], "3"],
  ];
  for (const [[x, y], digit] of clues) {
    await hand.click([x + 0.5, y + 0.5]);
    await hand.key(digit);
  }
  await hand.key("Escape");

  await hand.finishes("perforated-grid", 100);
});

test("the coloured picture takes at most 65 actions from New: two clue blocks, two clue colours, sixteen numbers", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create(async (dialog) => {
    await hand.size(dialog, 5, 5);
    for (const side of ["Columns, top", "Rows, left"]) await hand.press(dialog.getByLabel(side));
  });
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));

  // Clue 2 is red and has the number 4, Clue 3 is teal and has 6. With Alt they follow each other in one stack.
  await hand.toolset("Picture clues");
  await hand.key("4");
  await hand.click([0.5, -0.62]);
  await hand.type("2 Enter 2 Enter 3 Alt+6 2 Enter Alt+4 2 Alt+6 1 Enter Alt+4 2 Alt+6 1 Alt+4");
  await hand.click([-0.62, 0.5]);
  await hand.type("1 Space 1 Space 1 Enter 5 Enter 3 Enter Alt+6 1 Space 1 Enter 2 Escape");

  await hand.finishes("coloured-picture", 65);
});

test("split sums take at most 60 actions from New: fourteen dark cells, nine cuts, thirteen totals", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 5, 5));

  // Ruled, and dark cells: the top row and the left column, then five inside.
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  await hand.ready("Dark cell");
  await hand.drag([0.5, 0.5], [4.5, 0.5]);
  await hand.drag([0.5, 1.5], [0.5, 4.5]);
  for (const [x, y] of [[1, 1], [3, 1], [2, 2], [3, 3], [4, 4]] as Point[]) await hand.click([x + 0.5, y + 0.5]);
  // Nine cuts. One trace cuts all the cells that it crosses from corner to corner.
  await hand.key("b");
  await hand.finer([1, 1], [4, 4]);
  await hand.finer([2, 0], [4, 2]);
  for (const [x, y] of [[4, 0], [0, 2], [0, 3], [0, 4]] as Point[]) await hand.finer([x, y], [x + 1, y + 1]);

  // A total stands in the piece towards the cells that it counts: above the cut for a row, below it for a column.
  await hand.key("3");
  const totals: [x: number, y: number, row: string, column: string][] = [
    [2, 0, "", "7"], [4, 0, "", "20"], [1, 1, "7", "7"], [3, 1, "5", "8"], [0, 2, "4", ""], [2, 2, "17", "11"], [0, 3, "4", ""],
    [3, 3, "6", "9"], [0, 4, "19", ""],
  ];
  for (const [x, y, row, column] of totals) {
    for (const [total, point] of [[row, [x + 0.67, y + 0.33]], [column, [x + 0.33, y + 0.67]]] as [string, Point][]) {
      if (!total) continue;
      await hand.click(point);
      await hand.type(total);
    }
  }
  await hand.key("Escape");

  await hand.finishes("split-sums", 60);
});

test("the mixed 6 × 6 takes at most 60 actions from New, with a row in End and then a correction in Start", async ({ designer, page }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 6, 6));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));

  // A cage with its total, two arrows, a path that begins with a bulb, and five inequality signs, from Number grids.
  await hand.key("5");
  await hand.drag([0.5, 4.5], [1.5, 4.5], [1.5, 5.5]);
  await hand.type("12 Enter");
  await hand.key("7");
  await hand.drag([4.5, 0.5], [4.5, 2.5]);
  await hand.drag([5.5, 5.5], [3.5, 5.5]);
  await hand.key("6");
  await hand.drag([0.5, 2.5], [2.5, 2.5], [2.5, 4.5]);
  await hand.key("0");
  for (const point of [[1.1, 0.5], [2.9, 1.5], [5.5, 2.1], [3.9, 3.5], [4.5, 3.9]] as Point[]) await hand.click(point);
  // Two grey cells.
  await hand.key("f");
  await hand.press(page.locator("fieldset", { hasText: "Colour" }).getByRole("button", { name: "Grey", exact: true }));
  await hand.click([1.5, 1.5]);
  await hand.click([5.5, 3.5]);
  // Four small numbers, each in the upper left corner of its cell.
  await hand.key("3");
  for (const [[x, y], number] of [[[0, 0], "1"], [[3, 0], "2"], [[3, 2], "3"], [[4, 4], "5"]] as [Point, string][]) {
    await hand.finer([x + 0.2, y + 0.2]);
    await hand.type(number);
  }
  await hand.key("Escape");

  // End gets the upper row and the way on from the path.
  await hand.key("x");
  await hand.key("2");
  await hand.press(hand.panel.getByLabel("Continue in the next place"));
  await hand.click([0.5, 0.5]);
  await hand.type("315264 Escape");
  await hand.key("l");
  await hand.press(hand.ink("Blue"));
  await hand.press(hand.panel.getByRole("group", { name: "Starts with" }).getByRole("button", { name: "No end", exact: true }));
  await hand.drag([2.5, 4.5], [3.5, 4.5], [3.5, 3.5]);
  // Back in Start, the last of the small numbers is corrected. End says nothing about it, so nothing is to be done there.
  await hand.key("x");
  await hand.key("3");
  await hand.finer([4.2, 4.2]);
  await hand.type("4 Escape");

  await hand.finishes("mixed-6x6", 60);
});

test("a 9 × 9 takes at most 60 actions from New: twenty-five givens and the boxes", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create(async (dialog) => {
    await hand.size(dialog, 9, 9);
    await hand.press(dialog.getByText("Ruled"));
  });
  // The boxes are heavier lines of the grid. The number in the field is replaced, and Enter settles it.
  await hand.key("g");
  await hand.fill(hand.panel.getByLabel("Heavier every"), "3");
  await hand.key("Enter");

  // Each given takes a click and its digit. The last one needs no Esc, as Save writes what is typed.
  await hand.key("1");
  const givens = ["8...15.7.", "9......8.", "..27...5.", "36...47.5", "5.......8", ".4.....2.", "1...6..9.", ".8.1..6..", "...4....."];
  for (const [y, row] of givens.entries()) {
    for (const { 0: digit, index } of row.matchAll(/\d/g)) {
      await hand.click([index + 0.5, y + 0.5]);
      await hand.key(digit);
    }
  }
  await hand.finishes("nine-boxes", 60);
});
