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

  // Every triangle is crossed by the middle of its row, from left to right.
  await hand.key("x");
  const inRow = (row: number, nth: number): Point => [3 + (nth - Math.min(row, 5 - row)) / 2, (row + 0.5) * Math.sqrt(0.75)];
  await hand.key("1");
  await hand.drag(inRow(3, 2), inRow(3, 10));
  await hand.drag(inRow(4, 2), inRow(4, 8));
  await hand.key("3");
  await hand.click(inRow(0, 4));
  await hand.drag(inRow(1, 4), inRow(1, 6));
  await hand.click(inRow(2, 2));
  await hand.drag(inRow(2, 4), inRow(2, 8));

  await hand.finishes("three-axis-picture");
});

test("a picture with tiles in two colours, whose clues are one colour or the same tiles", async ({ designer }) => {
  // An orange gem round a plum one. `a` is a tile with orange to the upper right and `b` to the upper left.
  const gem = ["..OOOOOO..", ".ObPPPPaO.", "ObPPPPPPaO", "OOOOOOOOOO", ".PaOOOObP.", "..PaOObP..", "...PabP...", "....PP...."];
  const hand = new Hand(designer);
  await hand.create(async (dialog) => {
    await hand.size(dialog, 10, 8);
    for (const side of ["Columns, top", "Rows, left"]) await hand.press(dialog.getByLabel(side));
  });
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  await hand.fill(hand.panel.getByLabel("Heavier every"), "5");
  await hand.key("Enter");

  // The picture comes first, in End. Its two colours take the places of navy and red among the ready-made tools, so the half
  // cell and all clues have them too.
  await hand.key("x");
  await hand.toolset("Picture clues");
  const paint = async (tile: string) => {
    for (const [y, row] of gem.entries()) {
      for (const { 0: run, index } of row.matchAll(new RegExp(`${tile}+`, "g"))) {
        const [from, to]: Point[] = [[index + 0.5, y + 0.5], [index + run.length - 0.5, y + 0.5]];
        await (run.length > 1 ? hand.drag(from!, to!) : hand.click(from!));
      }
    }
  };
  await hand.key("1");
  await hand.press(hand.panel.getByRole("button", { name: "Own colour" }));
  for (const [tool, tile, colour] of [["Cell 1", "O", "#e07a1f"], ["Cell 2", "P", "#7a3e8f"]] as const) {
    await hand.ready(tool);
    await hand.fill(hand.panel.getByRole("textbox", { name: "Code" }), colour);
    await paint(tile);
  }
  await hand.key("8");
  await paint("a");
  await hand.key("Shift+R");
  await paint("b");

  // The clues in Start, each stack read from its line. A run of one colour gets its number, and a tile in two colours needs
  // none: Space goes to its slot unless it is the first, and one more leaves the colours there. Alt+Shift+R turns them, and
  // taking the tool up again turns them back.
  await hand.key("x");
  const keys = { O: "Alt+2", P: "Alt+4", a: "Alt+9", b: "Alt+9 Alt+Shift+R" } as const;
  let last = "";
  const stack = (tiles: string): string => {
    const typed: string[] = [];
    for (const [run] of tiles.matchAll(/([OPab])\1*/g)) {
      const tile = run[0] as keyof typeof keys;
      if (tile !== last) typed.push(keys[tile]);
      if ("OP".includes(tile)) typed.push(String(run.length));
      else typed.push(...(typed.length > 1 ? ["Space", "Space"] : ["Space"]));
      last = tile;
    }
    return [...typed, "Enter"].join(" ");
  };
  await hand.key("2");
  await hand.click([0.5, -0.5]);
  await hand.type([...gem[0]!].map((_, x) => stack(gem.map((row) => row[x]).join(""))).join(" "));
  await hand.key("Escape");
  await hand.click([-0.5, 0.5]);
  await hand.type(gem.map(stack).join(" "));
  await hand.key("Escape");
  await hand.finishes("split-colour-picture");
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
  const solution = ["4.13", "13.2", "2431", ".12.", "4123", "24.1", ".214", "1342"];
  await hand.answer(solution, { at: (column, row) => (row < 4 ? large(column, row) : small(column, row - 4)) });
  await hand.finishes("two-grids");
});
