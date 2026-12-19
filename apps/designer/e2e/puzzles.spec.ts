/**
 * The proof puzzles of the plan, drawn from New. Each is kept in `examples/`, with a script beside it that checks that it
 * has one solution.
 */
import type { Point } from "../src/geometry/names";
import { expect, test } from "./designer";
import { Hand } from "./hand";

test("a picture on triangles with clues in three directions and empty lines", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create(async (dialog) => {
    await hand.press(dialog.getByText("Triangles"));
    await hand.fill(dialog.getByLabel("Cells along a side"), "3");
    for (const side of ["Rows, left", "\\ strips, lower right", "/ strips, upper right"]) await hand.press(dialog.getByLabel(side));
  });
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));

  // Clue 1 is navy and has the number 2, Clue 2 is red and has 4. Each stack is typed in the order that its line is read,
  // and Enter alone leaves a line empty.
  await hand.toolset("Picture clues");
  await hand.key("4");
  await hand.click([2.1, 0.4]);
  await hand.type("1 Enter 3 Enter 1 Space 5 Enter Alt+2 9 Enter 7 Enter");
  await hand.click([3.8, 5.7]);
  await hand.type("Enter Alt+4 1 Alt+2 4 Enter Alt+4 1 Alt+2 4 Enter Alt+4 3 Alt+2 4 Enter Alt+4 5 Alt+2 3 Enter 1");
  await hand.click([3.8, -0.5]);
  await hand.type("Enter Alt+4 1 Alt+2 1 Enter Alt+4 5 Alt+2 3 Enter Alt+4 3 Alt+2 4 Enter Alt+4 1 Alt+2 4 Enter 4 Escape");

  await hand.finishes("three-axis-picture");
});

test("two grids with cells of different sizes and lines that join them", async ({ designer, page }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 4, 4));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Paper" }));
  await hand.press(designer.button("Add grid"));
  const dialog = page.getByRole("dialog", { name: "Add grid" });
  await hand.size(dialog, 4, 4);
  await hand.fill(dialog.getByLabel("Size of a cell"), "0.6");
  await hand.press(dialog.getByRole("button", { name: "Add" }));
  await expect(dialog).toBeHidden();
  // The small grid stands seven cells to the right, at half the height of the large one.
  await hand.fill(hand.panel.getByLabel("Below Main grid"), "0.8");
  await hand.key("Enter");
  const small = (column: number, row: number): Point => [7 + 0.6 * (column + 0.5), 0.8 + 0.6 * (row + 0.5)];
  const large = (column: number, row: number): Point => [column + 0.5, row + 0.5];

  // Three lines with a bulb in both cells that they join. A line takes its measures from the grid that it starts on.
  await hand.key("6");
  await hand.press(hand.panel.getByRole("group", { name: "Ends with" }).getByRole("button", { name: "Bulb" }));
  await hand.pull(small(1, 0), large(2, 0));
  await hand.pull(small(1, 2), large(3, 1));
  await hand.pull(small(0, 3), large(3, 2));
  await hand.key("1");
  for (const [at, digit] of [
    [large(1, 0), "2"], [large(2, 1), "4"], [large(0, 3), "3"], [large(3, 3), "4"], [small(2, 1), "3"], [small(0, 2), "3"],
  ] as [Point, string][]) {
    await hand.click(at);
    await hand.key(digit);
  }
  await hand.key("Escape");
  await hand.finishes("two-grids");
});
