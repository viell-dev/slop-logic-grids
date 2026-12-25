/**
 * Whole journeys. An author draws a puzzle, gives it rules and proves it. Somebody else gets nothing but the file, stops
 * halfway, comes back, makes one mistake and finishes. Without the engine, the author has to know the answer.
 */
import { readFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";
import type { Point } from "../src/geometry/names";
import { Designer, expect, test } from "./designer";
import { Hand } from "./hand";
import { add, offers, open, panel, prove, put, puzzle, row, rulesFor, says, show, verdict, withEngine } from "./rulesView";

test.describe.configure({ timeout: 90_000 });

const centre = (x: number, y: number): Point => [x + 0.5, y + 0.5];

// ---- The author --------------------------------------------------------------------------------------------------------

/** Types a digit into each of some cells. */
async function print(hand: Hand, digits: readonly (readonly [x: number, y: number, digit: string])[], place = centre): Promise<void> {
  for (const [x, y, digit] of digits) {
    await hand.click(place(x, y));
    await hand.type(digit);
  }
  await hand.key("Escape");
}

/** Adds a ready-made rule about some marks, or about the whole grid. */
async function rule(page: Page, about: string, sentence: string | RegExp): Promise<void> {
  const before = await rulesFor(page, about).count();
  if (about === "everywhere") await panel(page).getByRole("button", { name: "Add a rule" }).click();
  else await row(page, about).click();
  await add(page, offers(page, about), sentence);
  await expect(rulesFor(page, about)).toHaveCount(before + 1);
}

/** Proves the puzzle, whose only answer is the one in End, or goes there now. */
async function proven(page: Page, copies = false): Promise<void> {
  await prove(page).click();
  await expect(verdict(page)).toContainText("Exactly one answer");
  if (copies) await panel(page).getByRole("button", { name: "Copy the answer to End" }).click();
  await expect(verdict(page)).toContainText("It is the one in End.");
  await expect(verdict(page)).toContainText("A solver can enter it, and Play says that it is solved.");
}

/** Writes what the player reads, and gives the file away. */
async function publish(designer: Designer, title: string, rules: string): Promise<string> {
  const { page } = designer;
  if (rules) {
    await show(designer);
    await page.getByRole("button", { name: "Write the rules…" }).click();
    await page.keyboard.type(rules);
    await page.keyboard.press("Escape");
  }
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  await page.keyboard.press("Enter");
  return (await designer.save()).text;
}

// ---- The solver --------------------------------------------------------------------------------------------------------

class Solver extends Designer {
  async shade(...cells: Point[]): Promise<void> {
    await this.button("Shade").click();
    for (const cell of cells) await this.drag([cell]);
  }
  async write(digits: readonly (readonly [x: number, y: number, digit: string])[], place = centre): Promise<void> {
    for (const [x, y, digit] of digits) {
      await this.drag([place(x, y)]);
      await this.page.keyboard.press(digit);
    }
  }
}
interface Solving {
  /** What the solver enters before the break. */
  begin(solver: Solver): Promise<void>;
  /** All the rest, with one mistake. */
  rest(solver: Solver): Promise<void>;
  /** Puts the mistake right. */
  mend(solver: Solver): Promise<void>;
}

/** Another person with another browser, who opens the file. */
async function solve(browser: Browser, file: string, title: string, rules: string, { begin, rest, mend }: Solving): Promise<void> {
  const context = await browser.newContext();
  const errors: string[] = [];
  const enter = async (): Promise<Solver> => {
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(String(error)));
    const solver = new Solver(page);
    await solver.goTo("./?play");
    return solver;
  };
  const first = await enter();
  await first.chooseFile(file);
  await expect(first.sheet).toBeVisible();
  await expect(first.page.getByRole("complementary", { name: "Puzzle" })).toContainText(rules || "This puzzle comes without written rules.");
  await begin(first);
  await first.button("Check").click();
  await expect(first.page.locator(".result")).toContainText("It may be unfinished.");
  const marks = await first.marks();
  await first.page.close();

  const again = await enter();
  await again.page.getByRole("button", { name: title }).click();
  await again.expectMarks(marks);
  await rest(again);
  await again.button("Check").click();
  await expect(again.page.locator(".result")).toContainText("This does not match the saved answer.");
  await mend(again);
  await again.button("Check").click();
  await expect(again.page.getByText("Solved!", { exact: true })).toBeVisible();
  await context.close();
  expect(errors).toEqual([]);
}

/** The guides for authors and for solvers go this way too, and the solver's one hands out the file. */
const GUIDE = JSON.parse(readFileSync(new URL("../../../docs/guide/two-thermometers.json", import.meta.url), "utf8")) as { id: string; title: string; rules: string };

test("a new number puzzle: the engine finds the answer that the author hasn't written down", async ({ designer, page, browser }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 4, 4));
  await hand.key("1");
  await print(hand, [[2, 2, "2"], [0, 1, "3"], [0, 3, "1"]]);
  await hand.toolset("Number grids");
  await hand.key("6");
  await hand.drag(centre(0, 0), centre(2, 0));
  await hand.drag(centre(3, 3), centre(3, 1));
  if (withEngine) {
    await show(designer);
    await panel(page).getByLabel("The player enters").selectOption("numbers");
    await rule(page, "everywhere", "No digit repeats in a row or column.");
    await rule(page, "Thermometer", /^The digits along a thermometer rise/);
    await proven(page, true);
  } else await hand.answer(["2341", ".214", "41.3", ".432"]);
  const file = await publish(designer, GUIDE.title, GUIDE.rules);
  if (withEngine) expect({ ...(JSON.parse(file) as object), id: GUIDE.id }).toEqual(GUIDE);
  await solve(browser, file, GUIDE.title, GUIDE.rules, {
    begin: (solver) => solver.write([[0, 0, "2"], [1, 0, "3"], [2, 0, "4"], [3, 0, "1"], [1, 1, "2"]]),
    rest: (solver) => solver.write([[2, 1, "1"], [3, 1, "4"], [0, 2, "4"], [1, 2, "1"], [3, 2, "2"], [1, 3, "4"], [2, 3, "3"], [3, 3, "2"]]),
    mend: (solver) => solver.write([[3, 2, "3"]]),
  });
});

test("a changed example: a dot moves, there are two answers, and one more digit leaves a single one", async ({ designer, page, browser }) => {
  const hand = new Hand(designer);
  await open(designer, puzzle());
  await designer.button("Start").click();
  await hand.toolset("Number grids");
  await hand.key("9");
  await designer.drag([[4, 4.5]], "right");
  await hand.click([1, 3.5]);
  if (withEngine) {
    await show(designer);
    await prove(page).click();
    await expect(verdict(page)).toContainText("More than one answer");
    await designer.button("Start").click();
  }
  await hand.key("1");
  await print(hand, [[1, 0, "4"]]);
  if (withEngine) {
    await show(designer);
    await proven(page);
  }
  const rest = [["2.153", "53241", "15432"], ["42315", "31524"]].map((lines, i) =>
    lines.flatMap((line, y) => [...line].flatMap((digit, x) => (digit === "." ? [] : [[x, y + 3 * i, digit] as const]))));
  await solve(browser, await publish(designer, "Dots and cages again", ""), "Dots and cages again", "The digits in a cage add up to its number.", {
    begin: (solver) => solver.write(rest[0]!),
    rest: async (solver) => {
      await solver.write([[0, 3, "3"]]);
      await solver.write(rest[1]!.slice(1));
    },
    mend: (solver) => solver.write([[0, 3, "4"]]),
  });
});

test("digits with shading: both have rules, and a cell can hold both", async ({ designer, page, browser }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 4, 4));
  await hand.key("1");
  await print(hand, [[0, 0, "2"], [1, 0, "3"], [3, 1, "3"], [0, 2, "1"], [2, 3, "4"]]);
  await hand.key("3");
  for (const [x, y, count] of [[1, 1, "3"], [3, 2, "1"]] as const) {
    await hand.finer([x + 0.2, y + 0.2]);
    await hand.type(count);
  }
  await hand.key("Escape");
  await hand.answer(["..14", "412.", ".432", "32.1"]);
  await hand.toolset("Loops and walls");
  await hand.key("8");
  const shaded = [centre(2, 0), centre(0, 1), centre(1, 2), centre(3, 3)] as const;
  for (const cell of shaded) await hand.click(cell);
  if (withEngine) {
    await show(designer);
    await rule(page, "everywhere", "No digit repeats in a row or column.");
    await rule(page, "everywhere", "In every row or column, the number of cells with shade is 1.");
    await rule(page, "Clue", "The number on a clue is how many cells that touch it by side or corner have shade.");
    await proven(page);
  }
  const rules = "Shade one cell in every row and column. A small number counts the shaded cells around it.";
  await solve(browser, await publish(designer, "Four shades", rules), "Four shades", rules, {
    begin: async (solver) => {
      await solver.write([[2, 0, "1"], [3, 0, "4"], [0, 1, "4"]]);
      await solver.shade(shaded[0], shaded[1]);
    },
    rest: async (solver) => {
      await solver.button("Write").click();
      await solver.write([[1, 1, "1"], [2, 1, "2"], [1, 2, "4"], [2, 2, "3"], [3, 2, "2"], [0, 3, "3"], [1, 3, "2"], [3, 3, "1"]]);
      await solver.shade(shaded[2], centre(2, 3));
    },
    mend: (solver) => solver.shade(centre(2, 3), shaded[3]),
  });
});

test("a loop along the sides", async ({ designer, page, browser }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 4, 4));
  await hand.key("1");
  await print(hand, [[3, 0, "0"], [0, 1, "3"], [0, 2, "3"], [2, 2, "1"], [3, 2, "1"], [2, 3, "3"]]);
  await hand.key("x");
  await hand.toolset("Loops and walls");
  await hand.key("1");
  await hand.press(hand.ink("Blue"));
  await hand.drag([0, 0], [2, 0], [2, 1], [3, 1], [3, 4], [2, 4], [2, 3], [0, 3], [0, 2], [1, 2], [1, 1], [0, 1], [0, 0]);
  await designer.button("Play").click();
  await page.getByRole("dialog").getByRole("button", { name: "The loop matters" }).click();
  if (withEngine) {
    await show(designer);
    await rule(page, "everywhere", "The line is one loop along the sides of cells.");
    await rule(page, "Clue", "The number on a clue is how many of its sides the line uses.");
    await proven(page);
  }
  const rules = "Draw one loop. A number tells how many sides of its cell the loop uses.";
  await solve(browser, await publish(designer, "A crooked loop", rules), "A crooked loop", rules, {
    begin: (solver) => solver.drag([[0, 0], [2, 0], [2, 1], [3, 1]]),
    rest: async (solver) => {
      await solver.drag([[3, 1], [3, 4], [2, 4], [2, 3], [0, 3], [0, 2], [1, 2], [1, 1], [0, 1], [0, 0]]);
      await solver.drag([[1, 1], [2, 1]]);
    },
    mend: (solver) => solver.drag([[1, 1], [2, 1]]),
  });
});

test("walls between areas, before the author knows where they go", async ({ designer, page, browser }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 4, 4));
  await hand.toolset("Loops and walls");
  await hand.key("6");
  await print(hand, [[0, 1, "2"], [1, 0, "4"], [3, 0, "2"], [0, 3, "4"], [2, 3, "2"], [3, 3, "2"]]);
  if (withEngine) {
    await show(designer);
    await panel(page).getByLabel("The player enters").selectOption("walls between areas");
    await rule(page, "everywhere", "Every area is a rectangle.");
    await rule(page, "Clue", "There is exactly one clue in every area.");
    await rule(page, "Clue", "The number on a clue is how many cells are in its area.");
    await proven(page, true);
  } else {
    await hand.key("x");
    await hand.key("a");
    await hand.press(hand.panel.getByText("Sides", { exact: true }));
    await hand.press(hand.panel.getByLabel("Label"));
    await hand.drag(centre(0, 0), centre(0, 1));
    await hand.drag(centre(1, 0), centre(2, 0), centre(2, 1), centre(1, 1));
    await hand.drag(centre(3, 0), centre(3, 1));
    await hand.drag(centre(0, 2), centre(1, 2), centre(1, 3), centre(0, 3));
    await hand.drag(centre(2, 2), centre(2, 3));
    await hand.drag(centre(3, 2), centre(3, 3));
  }
  const rules = "Divide the grid into rectangles. Each holds one number, which is how many cells it has.";
  await solve(browser, await publish(designer, "Six rectangles", rules), "Six rectangles", rules, {
    begin: async (solver) => {
      await solver.button("Border").click();
      await solver.drag([[1, 0], [1, 2]]);
      await solver.drag([[3, 0], [3, 4]]);
    },
    rest: async (solver) => {
      await solver.button("Border").click();
      await solver.drag([[0, 2], [4, 2]]);
      await solver.drag([[2, 2], [2, 4]]);
      await solver.drag([[0, 3], [1, 3]]);
    },
    mend: (solver) => solver.drag([[0, 3], [1, 3]]),
  });
});

test("two grids with lines that join them", async ({ designer, page, browser }) => {
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 3, 3));
  await hand.key("g");
  await designer.button("Add grid").click();
  const dialog = page.getByRole("dialog", { name: "Add grid" });
  await hand.size(dialog, 3, 3);
  await dialog.getByRole("button", { name: "Add" }).click();
  await hand.fill(hand.panel.getByLabel("Right of Main grid"), "5");
  await hand.key("Enter");
  const other = (x: number, y: number): Point => centre(x + 5, y);
  await hand.toolset("Basics");
  await hand.key("6");
  await hand.pull(centre(2, 0), other(0, 1));
  await hand.pull(centre(2, 1), other(0, 2));
  await hand.pull(centre(2, 2), other(0, 0));
  await hand.key("1");
  await print(hand, [[0, 1, "2"]]);
  await print(hand, [[2, 0, "3"], [1, 1, "2"]], other);
  if (withEngine) {
    await show(designer);
    await panel(page).getByLabel("The player enters").selectOption("numbers");
    await rule(page, "everywhere", "No digit repeats in a row or column.");
    await rule(page, "Thin line", /^The digits in a thin line are all the same/);
    await proven(page, true);
  } else {
    await hand.toolset("Number grids");
    await hand.answer(["123", ".31", "312"]);
    await print(hand, [[0, 0, "2"], [1, 0, "1"], [0, 1, "3"], [2, 1, "1"], [0, 2, "1"], [1, 2, "3"], [2, 2, "2"]], other);
  }
  const rules = "Every row and column holds 1 to 3. Joined cells hold the same digit.";
  await solve(browser, await publish(designer, "Twins", rules), "Twins", rules, {
    begin: (solver) => solver.write([[0, 0, "1"], [1, 0, "2"], [2, 0, "3"], [1, 1, "3"], [2, 1, "1"], [0, 2, "3"], [1, 2, "1"], [2, 2, "2"]]),
    rest: (solver) => solver.write([[0, 0, "2"], [1, 0, "1"], [0, 1, "3"], [2, 1, "2"], [0, 2, "1"], [1, 2, "3"], [2, 2, "2"]], other),
    mend: (solver) => solver.write([[2, 1, "1"]], other),
  });
});

test("a rule that nobody has made ready is built from blocks", async ({ designer, page, browser }) => {
  test.skip(!withEngine, "Blocks are what the engine offers.");
  const hand = new Hand(designer);
  await hand.create((dialog) => hand.size(dialog, 4, 4));
  await hand.key("8");
  for (const [x, y] of [[2, 0], [1, 1], [0, 2], [3, 3]] as const) await hand.finer([x + 0.2, y + 0.2]);
  await hand.key("1");
  await print(hand, [[0, 0, "4"], [1, 0, "1"], [0, 1, "2"], [3, 1, "4"], [1, 2, "2"]]);
  await show(designer);
  await panel(page).getByLabel("The player enters").selectOption("numbers");
  await rule(page, "everywhere", "No digit repeats in a row or column.");
  await row(page, "White dot").click();
  await panel(page).getByRole("button", { name: "Build your own rule" }).click();
  // The author looks for the words that they would say, though "is more than" is only another word on "is".
  await put(page, "more than", "___ is more than ___");
  await put(page, "digit of", "the digit of the white dot");
  await put(page, "2", "2");
  await expect(says(page)).toContainText("For every white dot, the digit of the white dot is more than 2.");
  await page.keyboard.press("Enter");
  await proven(page, true);
  const rules = "Every row and column holds 1 to 4. A digit under a dot is more than 2.";
  await solve(browser, await publish(designer, "High dots", rules), "High dots", rules, {
    begin: (solver) => solver.write([[2, 0, "3"], [3, 0, "2"], [1, 1, "3"]]),
    rest: (solver) => solver.write([[2, 1, "1"], [0, 2, "3"], [2, 2, "4"], [3, 2, "1"], [0, 3, "1"], [1, 3, "4"], [2, 3, "3"], [3, 3, "3"]]),
    mend: (solver) => solver.write([[2, 3, "2"]]),
  });
});

test("a picture on triangles without any rules: its other half is what the eye expects", async ({ designer, page, browser }) => {
  await designer.create("Triangles", { "Cells along a side": 2 });
  const hand = new Hand(designer);
  const height = Math.sqrt(3) / 2;
  const upper: Point[] = [[2, 0.7], [3, 0.7], [4, 0.7], [2.5, 1.6], [3, 1.1], [3.5, 1.6]].map(([x, y]) => [x!, y! * height]);
  const lower = upper.map(([x, y]): Point => [x, 4 * height - y]);
  await hand.toolset("Loops and walls");
  await hand.key("8");
  for (const cell of upper) await hand.click(cell);
  await hand.key("x");
  for (const cell of lower) await hand.click(cell);
  if (withEngine) {
    // Without rules there is nothing to prove, and that is no fault of the puzzle.
    await show(designer);
    await expect(prove(page)).toBeDisabled();
    await expect(panel(page)).toContainText("Nothing in Start needs a rule.");
    await expect(panel(page)).toContainText("There are no rules yet.");
  }
  await solve(browser, await publish(designer, "Half a star", ""), "Half a star", "", {
    begin: (solver) => solver.shade(lower[0]!, lower[1]!, lower[2]!),
    rest: (solver) => solver.shade(lower[3]!, lower[4]!, [2, 4 * height - 1.6 * height]),
    mend: (solver) => solver.shade([2, 4 * height - 1.6 * height], lower[5]!),
  });
});
