/**
 * The proof puzzles of the plan that are answered with lines, borders and areas, drawn from New with their solution in
 * End. Each is kept in `examples/`, with a script beside it that finds its one solution and compares End with it.
 */
import type { Point } from "../src/geometry/names";
import { test } from "./designer";
import { Hand } from "./hand";

const centre = (x: number, y: number): Point => [x + 0.5, y + 0.5];

test("an edge loop: numbers in cells, crosses on sides, and a border that closes", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 5, 5));
  await hand.key("1");
  for (const [x, y, count] of [[0, 0, "2"], [1, 0, "1"], [3, 0, "3"], [2, 2, "0"], [3, 2, "3"], [0, 3, "2"], [2, 3, "2"]] as const) {
    await hand.click(centre(x, y));
    await hand.key(count);
  }
  await hand.key("Escape");
  await hand.toolset("Loops and walls");
  await hand.key("3");
  await hand.click([1.5, 5]);
  await hand.click([0, 3.5]);
  // The whole loop is one trace along the dots.
  await hand.key("x");
  await hand.key("1");
  await hand.press(hand.ink("Blue"));
  await hand.drag([0, 0], [4, 0], [4, 1], [3, 1], [3, 2], [4, 2], [4, 3], [3, 3], [3, 4], [1, 4], [1, 3], [0, 3], [0, 0]);
  await hand.press(designer.button("Play"));
  await hand.press(designer.page.getByRole("dialog").getByRole("button", { name: "The loop matters" }));
  await hand.press(designer.button("End"));
  await hand.finishes("edge-loop");
});

test("a pearl loop: a line through centres that closes, and shows over black and white pearls", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 6, 6));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  await hand.toolset("Loops and walls");
  await hand.key("4");
  for (const [x, y] of [[0, 3], [1, 5]] as const) await hand.click(centre(x, y));
  await hand.key("5");
  for (const [x, y] of [[4, 1], [0, 2], [4, 5]] as const) await hand.click(centre(x, y));
  await hand.key("x");
  await hand.key("2");
  await hand.drag(centre(2, 1), centre(4, 1), centre(4, 5), centre(0, 5), centre(0, 2), centre(2, 2), centre(2, 1));
  await hand.finishes("pearl-loop");
});

test("a division into rectangles: six areas, of which two of one size touch and stay two", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 6, 6));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  await hand.toolset("Loops and walls");
  await hand.key("6");
  for (const [x, y, size] of [[1, 0, "6"], [4, 1, "8"], [5, 1, "3"], [2, 2, "12"], [5, 4, "3"], [4, 5, "4"]] as const) {
    await hand.click(centre(x, y));
    await hand.type(size);
  }
  await hand.key("Escape");
  await hand.key("x");
  await hand.key("a");
  await hand.press(hand.panel.getByText("Sides", { exact: true }));
  await hand.press(hand.panel.getByLabel("Label"));
  await hand.press(hand.ink("Blue"));
  await hand.drag(centre(0, 0), centre(2, 0), centre(2, 1), centre(0, 1));
  await hand.drag(centre(3, 0), centre(3, 3), centre(4, 3), centre(4, 0));
  await hand.drag(centre(5, 0), centre(5, 2));
  await hand.drag(centre(0, 2), centre(0, 5), centre(1, 5), centre(1, 2), centre(2, 2), centre(2, 5));
  await hand.drag(centre(5, 3), centre(5, 5));
  await hand.drag(centre(3, 4), centre(4, 4), centre(4, 5), centre(3, 5));
  await hand.finishes("rectangle-division");
});

test("a word search with a cut-out outline: three highlights that share letters stay three", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 6, 6));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  for (const cells of [[[0, 0], [1, 0]], [[4, 0], [5, 0], [5, 1]], [[0, 1]], [[5, 4], [5, 5]], [[0, 5]]] as [number, number][][]) {
    await hand.drag(...cells.map(([x, y]) => centre(x, y)));
  }
  await hand.toolset("Words");
  await hand.key("1");
  for (const [x, y, letters] of [[2, 0, "ET"], [1, 1, "HNRE"], [0, 2, "SEUEAI"], [0, 3, "TIDESC"], [0, 4, "ALMFT"], [1, 5, "ODAY"]] as const) {
    await hand.click(centre(x, y));
    await hand.type([...letters].join(" "));
  }
  // The words to look for stand beside the grid and belong to no cell.
  await hand.toolset("Loops and walls");
  await hand.key("Alt+6");
  for (const [y, word] of [[2, "DUNE"], [3, "REEF"], [4, "TIDE"]] as const) {
    await hand.pull([7.75, y]);
    await hand.type([...word].join(" "));
  }
  await hand.key("Escape");
  await hand.key("x");
  await hand.toolset("Words");
  await hand.key("6");
  await hand.drag(centre(0, 3), centre(3, 3));
  await hand.drag(centre(2, 3), centre(2, 0));
  await hand.drag(centre(3, 1), centre(3, 4));
  await hand.finishes("cut-out-word-search");
});

/** The pieces that the window falls into, each with a letter of its own. A dot is a hole. */
const PIECES = ["aaabbbc", "a.d.b.c", "eddffcc", "eedfggg", ".e.f.gh", "iiiihhh"];

/** The straight stretches along which two pieces meet, but for the walls that the puzzle shows. */
function stretches(shown: readonly string[]): [Point, Point][] {
  const at = (x: number, y: number) => PIECES[y]?.[x] ?? ".";
  const found: [Point, Point][] = [];
  for (const [dx, dy, lines, length] of [[0, 1, 7, 6], [1, 0, 6, 7]] as const) {
    for (let line = 1; line < lines; line++) {
      let from: Point | null = null;
      for (let i = 0; i <= length; i++) {
        const [x, y] = dy ? [line, i] : [i, line];
        const [one, other] = [at(x - dy, y - dx), at(x, y)];
        const parts = i < length && one !== "." && other !== "." && one !== other && !shown.includes(`${x},${y},${x + dx},${y + dy}`);
        if (parts) from ??= [x, y];
        else if (from) {
          found.push([from, [x, y]]);
          from = null;
        }
      }
    }
  }
  return found;
}

test("a window with offset holes: walls with a diamond on each, and block shapes", async ({ designer }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 7, 6));
  await hand.key("g");
  await hand.press(hand.panel.getByRole("button", { name: "Ruled" }));
  for (const [x, y] of [[1, 1], [3, 1], [5, 1], [0, 4], [2, 4], [4, 4]] as const) await hand.click(centre(x, y));
  // Four walls, and a diamond on the middle of each: black between pieces of one shape, open between two shapes.
  const walls: [Point, Point][] = [[[5, 2], [5, 3]], [[1, 2], [1, 3]], [[3, 3], [3, 4]], [[6, 4], [7, 4]]];
  await hand.key("4");
  for (const wall of walls) await hand.drag(...wall);
  await hand.key("s");
  await hand.press(hand.panel.getByRole("button", { name: "diamond", exact: true }));
  for (const [i, [[a, b], [c, d]]] of walls.entries()) {
    if (i === 1) await hand.press(hand.panel.getByLabel("Open"));
    await hand.click([(a + c) / 2, (b + d) / 2]);
  }
  await hand.press(hand.panel.getByLabel("Open"));
  // Block shapes are made on the pad: the L it begins with, then a T, then four cells in a line.
  await hand.press(hand.panel.getByRole("button", { name: "Block shape" }));
  await hand.act(() => hand.panel.getByRole("slider", { name: "Size" }).fill("0.7"));
  const pad = async (...cells: [column: number, row: number][]) => {
    for (const [column, row] of cells) await hand.press(hand.panel.getByRole("button", { name: `Column ${column}, row ${row}` }));
  };
  await hand.click(centre(0, 0));
  await pad([3, 3], [3, 4]);
  await hand.click(centre(2, 3));
  await pad([3, 3], [2, 5]);
  await hand.click(centre(2, 5));
  // The pieces, with a border along every side where two of them meet.
  await hand.key("x");
  await hand.key("4");
  await hand.press(hand.ink("Blue"));
  for (const stretch of stretches(walls.map(([from, to]) => `${from},${to}`))) await hand.drag(...stretch);
  await hand.finishes("perforated-window");
});
