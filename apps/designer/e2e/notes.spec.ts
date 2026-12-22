import { readFileSync } from "node:fs";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { Fields, toSheet } from "../src/geometry/fields";
import { centreOf } from "../src/geometry/shape";
import { expect, test, type Designer } from "./designer";

const example = (name: string) => readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8");
const nine = example("nine-boxes-play");
async function open(designer: Designer, file = nine) {
  await designer.load(file);
  await expect(designer.message()).toContainText("Opened");
}
const notes = (designer: Designer, kind: string) => designer.sheet.locator(`[data-note="${kind}"]`);

test("keyboard alone changes modes, writes over notes and returns to six selected cells on reload", async ({ designer, page }) => {
  await open(designer);
  const { button, sheet } = designer;
  const press = (key: string) => page.keyboard.press(key);
  await press("Alt+p");
  await expect(button("Answer")).toHaveAttribute("aria-pressed", "true");
  for (let i = 0; i < 6; i++) await press("Tab");
  for (let i = 0; i < 5; i++) await press("Shift+ArrowRight");
  await expect(button("Corner")).toHaveAttribute("aria-pressed", "true");
  await press("3");
  await press("Space");
  await press("4");
  await expect(notes(designer, "corner")).toHaveText(Array(6).fill("3"));
  await expect(notes(designer, "centre")).toHaveText(Array(6).fill("4"));
  await press("Space");
  await press("5");
  await expect(notes(designer, "corner")).toHaveCount(0);
  await expect(sheet.locator("[data-key]")).toHaveCount(31);
  await press("Home");
  await press("+");
  const view = await designer.view();
  await page.reload();
  await expect(button("Answer")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => designer.view()).toEqual(view);
  await expect(page.locator("#playing-where")).toContainText("6 selected");
  await expect(sheet.locator("[data-key]")).toHaveCount(31);
  await press("Delete");
  await expect(notes(designer, "corner")).toHaveCount(6);
  await expect(notes(designer, "centre")).toHaveCount(6);
  await press("Control+z");
  await press("Control+z");
  await press("Shift+Digit2");
  await expect(notes(designer, "corner")).toHaveText(Array(6).fill("23"));
  await press("Control+Digit6");
  await expect(notes(designer, "centre")).toHaveText(Array(6).fill("46"));
  await expect(button("Answer")).toHaveAttribute("aria-pressed", "true");
  await press("Control+Enter");
  await expect(page.getByText(/Notes are ignored/)).toBeVisible();
});

test("mouse alone selects, notes, hides, clears and restores a row with both guides", async ({ designer, page }, info) => {
  await open(designer);
  const { button, sheet } = designer;
  await button("Play").click();
  const helper = (name: string) => page.getByRole("switch", { name });
  for (const name of ["Lines through my selection", "Lines through the pointer", "With the region around it", "Grey out used-up digits"]) {
    await expect(helper(name)).not.toBeChecked();
    await helper(name).check();
  }
  await designer.drag([[1.5, 1.5], [8.5, 1.5], [6.5, 1.5]]);
  await button("7").click();
  await button("Centre").click();
  await button("4").click();
  await button("Colour").click();
  await button("Green").click();
  await button("Answer").click();
  await button("1").click();
  await expect(button("1")).toHaveClass(/used/);
  await expect(button("1")).toBeEnabled();
  await expect(notes(designer, "corner")).toHaveCount(0);
  await expect(notes(designer, "colour")).toHaveCount(6);
  await button("Delete").click();
  await expect(button("1")).not.toHaveClass(/used/);
  await expect(notes(designer, "centre")).toHaveCount(6);
  await button("Hide notes").click();
  await expect(sheet.locator("[data-note]")).toHaveCount(0);
  await button("Hide notes").click();
  await designer.drag([[1.5, 1.5], [3.5, 1.5]]);
  await designer.move([4.5, 4.5]);
  await expect(sheet.locator('[data-guide="selection"] path')).toHaveCount(1);
  await expect(sheet.locator('[data-guide="pointer"]')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("row.png") });
  await button("Start again").click();
  await expect(sheet.locator("[data-note]")).toHaveCount(0);
  await button("Undo").click();
  await expect(notes(designer, "corner")).toHaveCount(6);
  await page.reload();
  await expect(helper("With the region around it")).toBeChecked();
  await expect(notes(designer, "centre")).toHaveCount(6);
  await button("Redo").click();
  await expect(sheet.locator("[data-note]")).toHaveCount(0);
  await button("Start").click();
  expect((await designer.save()).text).toBe(nine);
});

test("the two selection sizes have their own settings, with keypad shortcuts and a reverse cycle", async ({ designer, page }) => {
  await open(designer);
  const { button } = designer;
  await button("Play").click();
  const several = page.getByRole("combobox", { name: "Several cells" });
  await expect(several).toHaveValue("Corner");
  await several.selectOption("Centre");
  await designer.drag([[1.5, 1.5], [3.5, 1.5]]);
  await expect(button("Centre")).toHaveAttribute("aria-pressed", "true");
  await button("7").click({ modifiers: ["Shift"] });
  await expect(notes(designer, "corner")).toHaveText(["7", "7", "7"]);
  await page.keyboard.press("Shift+Space");
  await expect(button("Corner")).toHaveAttribute("aria-pressed", "true");
  await button("3").click({ modifiers: ["Control"] });
  await expect(notes(designer, "centre")).toHaveText(["3", "3", "3"]);
  await expect(button("Corner")).toHaveAttribute("aria-pressed", "true");
  await designer.drag([[1.5, 0.5]]);
  await expect(button("Answer")).toHaveAttribute("aria-pressed", "true");
  await expect(several).toHaveValue("Corner");
  await button("Centre").click();
  await designer.drag([[1.5, 1.5], [3.5, 1.5]]);
  await expect(button("Centre")).toHaveAttribute("aria-pressed", "true");
  await button("Answer").click();
  await button("4").click();
  await expect(notes(designer, "centre")).toHaveCount(0);
  await designer.drag([[1.5, 0.5]]);
  await expect(several).toHaveValue("Answer");
  await page.reload();
  await expect(several).toHaveValue("Answer");
});

test("clear a selection, retrace with Shift and find a digit from a given or answer", async ({ designer, page }, info) => {
  await open(designer);
  const { sheet, button } = designer;
  await button("Play").click();
  const helper = (name: string) => page.getByRole("switch", { name });
  for (const name of ["Lines through my selection", "Lines through the pointer", "With the region around it", "Highlight matching digits"]) {
    await helper(name).check();
  }
  const where = page.locator("#playing-where");
  await designer.drag([[1.5, 1.5], [6.5, 1.5]]);
  await page.keyboard.down("Shift");
  await designer.drag([[1.5, 1.5], [3.5, 1.5], [1.5, 1.5]]);
  await expect(where).toContainText("3 selected");
  await designer.drag([[1.5, 1.5], [3.5, 1.5], [1.5, 1.5]]);
  await page.keyboard.up("Shift");
  await expect(where).toContainText("6 selected");
  await button("8").click();
  await button("4").click();
  await designer.drag([[3.5, 1.5]]);
  await expect(where).toBeEmpty();
  await expect(button("8")).toBeDisabled();
  await designer.drag([[2.5, 0.5]]);
  await button("8").click();
  const matches = sheet.locator('[data-guide="matching"]');
  await expect(matches).toHaveCount(1);
  const rims = await matches.locator("path").first().getAttribute("d");
  await designer.drag([[0.5, 0.5]]);
  await expect(where).toContainText("Given 8");
  await expect(button("8")).toBeDisabled();
  await expect(matches.locator("path").first()).toHaveAttribute("d", rims!);
  await designer.move([4.5, 5.5]);
  await expect(sheet.locator("[data-guide]")).toHaveCount(3);
  await page.screenshot({ path: info.outputPath("matching.png") });
  await designer.drag([[-0.5, 1.5]]);
  await expect(where).toBeEmpty();
  await expect(matches).toHaveCount(0);
  await page.reload();
  await expect(helper("Highlight matching digits")).toBeChecked();
  await expect(where).toBeEmpty();
  await expect(button("1")).toBeDisabled();
});

test("the pointer follows a clue, the last crossed clue ticks its stack, and a cross survives Hide notes", async ({ designer, page }, info) => {
  const design = readDesign(example("split-colour-picture"));
  const grid = design.grids.get("g1.left")!;
  if (grid.kind === "clues") grid.gap = 0.5;
  await open(designer, writeDesign(design));
  const { sheet, button } = designer;
  await button("Play").click();
  await button("Fit").click();
  await page.getByRole("switch", { name: "Lines through the pointer" }).check();
  await expect(page.getByRole("switch", { name: "Lines through my selection" })).toHaveCount(0);
  await designer.drag([[2.5, 0.5], [7.5, 0.5]]);
  await designer.drag([[0.5, 0.5]], "right");
  const field = new Fields(design.grids).get("g1.left")!;
  const at = (line: number, slot: number) => toSheet(field, centreOf(field.lattice, field.lattice.cell(line, slot)));
  const tick = sheet.locator("[data-finished]");
  for (const slot of [0, 1, 2, 3, 4]) {
    await expect(tick).toHaveCount(0);
    await designer.drag([at(1, slot)], "right");
  }
  await expect(tick).toHaveCount(1);
  await expect(notes(designer, "crossed")).toHaveCount(5);
  await designer.move(at(3, 0));
  await expect(sheet.locator('[data-guide="pointer"]')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("clues.png") });
  await button("Hide notes").click();
  await expect(tick).toHaveCount(0);
  await expect(sheet.locator('[data-layer="selection"] path')).toHaveCount(2);
  await page.reload();
  await expect(button("Hide notes")).toHaveAttribute("aria-pressed", "true");
  await button("Hide notes").click();
  await expect(tick).toHaveCount(1);
  await button("Undo").click();
  await expect(tick).toHaveCount(0);
  await expect(notes(designer, "crossed")).toHaveCount(4);
});

test("the unedited picture has room for a tick even with its narrow gap", async ({ designer, page }, info) => {
  const file = example("split-colour-picture");
  await open(designer, file);
  const { sheet, button } = designer;
  await button("Play").click();
  await button("Fit").click();
  const field = new Fields(readDesign(file).grids).get("g1.left")!;
  const at = (line: number) => toSheet(field, centreOf(field.lattice, field.lattice.cell(line, 0)));
  for (const line of [0, 3]) await designer.drag([at(line)], "right");
  await expect(sheet.locator("[data-finished]")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("narrow.png") });
  await button("Help").click();
  const row = page.getByRole("heading", { name: /Right-click the last clue/ });
  await row.scrollIntoViewIfNeeded();
  await expect(page.getByRole("region", { name: "Help" }).locator("[data-finished]")).toHaveCount(1);
});

test("independent guide styles over a coloured grid and no irrelevant switches", async ({ designer, page }, info) => {
  await open(designer, example("shaded-latin-square"));
  await designer.button("Play").click();
  await expect(page.getByRole("switch", { name: /region|Grey/ })).toHaveCount(0);
  for (const name of ["Lines through my selection", "Lines through the pointer"]) {
    await page.getByRole("switch", { name }).check();
  }
  await designer.drag([[0.5, 3.5], [2.5, 3.5]]);
  await designer.button("1").click();
  await designer.move([3.5, 1.5]);
  await expect(designer.sheet.locator("[data-guide]")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("colour.png") });
  await designer.button("Help").click();
  await page.getByRole("heading", { name: /hold Shift and type for corner notes/ }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("help.png") });
});

test("the author can offer or remove a count without losing progress", async ({ designer, page }) => {
  const { button } = designer;
  await open(designer);
  await button("Play").click();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Digit7");
  await button("End").click();
  const count = page.getByRole("spinbutton", { name: "Grey out after" });
  await expect(count).toHaveValue("9");
  await count.fill("");
  await count.blur();
  await button("Play").click();
  await expect(page.getByRole("switch", { name: /Grey/ })).toHaveCount(0);
  await expect(notes(designer, "corner")).toHaveText("7");
  await button("End").click();
  await button("Undo").click();
  await expect(count).toHaveValue("9");
  await count.fill("4");
  await count.blur();
  expect(readDesign((await designer.save()).text).play).toEqual({ greyAfter: 4 });
});

test("reopening a file after a rule or answer correction keeps the solve, a changed clue starts fresh", async ({ designer, page }) => {
  const { button } = designer;
  await open(designer);
  await button("Play").click();
  await page.keyboard.press("Tab");
  await button("Centre").click();
  await button("3").click();
  await button("Start").click();
  const design = readDesign(nine);
  design.rules += " Use every digit.";
  const changed = design.end.get("text|g1/f:1,0")!;
  if ("text" in changed) changed.text = "2";
  await open(designer, writeDesign(design));
  await button("Play").click();
  await expect(notes(designer, "centre")).toHaveText("3");
  await button("Start").click();
  const clue = design.start.get("text|g1/f:0,0")!;
  if ("text" in clue) clue.text = "3";
  await open(designer, writeDesign(design));
  await button("Play").click();
  await expect(notes(designer, "centre")).toHaveCount(0);
  await expect(button("Undo")).toBeDisabled();
});

test("a full browser store reports an unsaved change and leaves the game playable", async ({ designer, page }) => {
  await open(designer);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("logic-grids/play/")) throw new DOMException("Full", "QuotaExceededError");
      set.call(this, key, value);
    };
  });
  await designer.button("Play").click();
  await expect(page.getByRole("alert")).toContainText("could not save");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Digit7");
  await expect(notes(designer, "corner")).toHaveText("7");
  await designer.button("Undo").click();
  await expect(notes(designer, "corner")).toHaveCount(0);
});
