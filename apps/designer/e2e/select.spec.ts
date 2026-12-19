/** Taking marks with Select, changing and moving them, and the double click that edits a text with its look. */
import type { Page } from "@playwright/test";
import type { Design, Ink, Key, LineLook, Mark } from "../src/document/design";
import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import type { Point } from "../src/geometry/names";
import { expect, test, type Designer } from "./designer";

const fill = (paint: Ink): Mark => ({ look: { paint } });
const text = (words: string): Mark => ({ look: { ink: "auto", size: 0.5, weight: 400, face: "sans" }, text: words });
const dot: Mark = { look: { shape: "dot", ink: "#1a2030", size: 0.3 } };
const thermometer = (...cells: string[]): Mark => ({ look: { ink: "#cdc6b8", width: 0.3, dash: "solid", ends: ["bulb", "none"] }, runs: [cells.map((cell) => `g1/f:${cell}`)] });
const cage = (...cells: string[]): Mark => ({ look: { outline: "dashes", ink: "auto", width: 0.04 }, cells: cells.map((cell) => `g1/f:${cell}`) });

/** A grid of 6 × 6 squares with these marks, and Select in hand. Sheet points are in cells, from the upper left corner of the grid. */
async function start(designer: Designer, marks: Record<Key, Mark>, tool = "v"): Promise<void> {
  const design = newDesign({ kind: "square", columns: 6, rows: 6 });
  for (const [key, mark] of Object.entries(marks)) design.start.set(key, mark);
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await designer.page.keyboard.press(tool);
}
const saved = async (designer: Designer): Promise<Design["start"]> => readDesign((await designer.save()).text).start;

const panel = (page: Page) => page.getByRole("complementary", { name: "Settings" });
const here = (page: Page) => page.getByRole("region", { name: "Here" }).getByRole("button");
const chosen = (page: Page) => panel(page).getByRole("heading", { level: 2 });
const ink = (page: Page, name: string) => panel(page).getByRole("group", { name: "Ink" }).getByRole("button", { name, exact: true });
const click = async (designer: Designer, point: Point, ...held: string[]) => {
  for (const key of held) await designer.page.keyboard.down(key);
  await designer.page.mouse.click(...(await designer.at(point)));
  for (const key of held) await designer.page.keyboard.up(key);
};

/** Four marks on one cell, from the top: a text, a line, a cage and a fill. */
const STACK: Record<Key, Mark> = {
  "fill|g1/f:1,1": fill("#ffe08a"), "area|#1": cage("1,1", "1,2"), "line|#2": thermometer("1,1", "2,1", "3,1"), "text|g1/f:1,1": text("5"),
};

test("Alt-click and Here take a mark from below others, and only that one changes and moves", async ({ designer, page }) => {
  await start(designer, STACK);
  await click(designer, [1.5, 1.5]);
  await expect(chosen(page)).toContainText("1 text");
  await expect(here(page)).toHaveText([/Text “5”/, /Line/, /Area/, /Fill/]);
  await click(designer, [1.5, 1.5], "Alt");
  await expect(chosen(page)).toContainText("1 line");
  await click(designer, [1.5, 1.5], "Alt");
  await expect(chosen(page)).toContainText("1 area");
  await expect(here(page).nth(2)).toHaveAttribute("aria-pressed", "true");
  // The list takes the fill at the bottom, and then the area again.
  await here(page).nth(3).click();
  await expect(chosen(page)).toContainText("1 fill");
  await here(page).nth(2).click();
  await ink(page, "Red").click();
  // What is selected is what a drag moves, also from below other marks.
  await designer.drag([[1.5, 1.5], [2.5, 2.5], [4.5, 2.5]]);
  const { "area|#1": moved, ...others } = Object.fromEntries(await saved(designer)) as Record<string, Mark>;
  expect(moved).toMatchObject({ look: { ink: "#c8452f", outline: "dashes" }, cells: ["g1/f:4,2", "g1/f:4,3"] });
  const { "area|#1": _, ...left } = STACK;
  expect(others).toEqual(left);
});

test("a double click with Text edits the words and the look of one text, and the next text is as it would have been", async ({ designer, page }) => {
  await start(designer, { "text|g1/f:1,1": text("7"), "text|g1/f:3,1": text("7") }, "t");
  const at = await designer.at([1.5, 1.5]);
  await page.mouse.dblclick(...at);
  await expect(chosen(page)).toHaveText(/Selected\s*Text · 1 text/);
  await page.keyboard.type("2");
  await panel(page).getByText("Bold", { exact: true }).click();
  await ink(page, "Red").click();
  // The keyboard goes back to the words, although the panel was used.
  await page.keyboard.type("!");
  await page.keyboard.press("Enter");
  await expect(panel(page).getByRole("heading", { level: 2 })).toContainText("Next mark");
  await designer.drag([[1.5, 3.5]]);
  await page.keyboard.type("8");
  await page.keyboard.press("Enter");
  expect(Object.fromEntries(await saved(designer))).toEqual({
    "text|g1/f:1,1": { look: { ink: "#c8452f", size: 0.5, weight: 700, face: "sans" }, text: "72!" },
    "text|g1/f:3,1": text("7"),
    "text|g1/f:1,3": { look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: "8" },
  });
  // Each look and each stretch of words is a step of its own.
  for (const words of ["", "72", "72", "72"]) {
    await page.keyboard.press("Control+z");
    if (words) await expect(designer.sheet.locator('[data-key="text|g1/f:1,1"]')).toHaveText(words);
  }
});

test("a double click with Select edits a text, and the label in a corner of a cage", async ({ designer, page }) => {
  await start(designer, { "text|#2": { ...text("Title"), at: "@1.5,-0.6" } as Mark, "area|#1": cage("1,1", "2,1") });
  await page.mouse.dblclick(...(await designer.at([1.5, -0.6])));
  await page.keyboard.type("s");
  await page.keyboard.press("Enter");
  await expect(designer.sheet.locator('[data-key^="text|"]')).toHaveText("Titles");
  await expect(chosen(page)).toContainText("1 text");
  await page.mouse.dblclick(...(await designer.at([2.5, 1.5])));
  await page.keyboard.type("12");
  await page.keyboard.press("Enter");
  expect((await saved(designer)).get("text|g1/f:1,1#0")).toMatchObject({ text: "12" });
});

test("Select same look takes every thermometer, and one colour changes them all in one step", async ({ designer, page }) => {
  const marks = { "line|#1": thermometer("0,0", "1,0"), "line|#2": thermometer("3,0", "4,1"), "line|#3": thermometer("0,4", "2,4"), "fill|g1/f:5,5": fill("#cdc6b8") };
  await start(designer, marks);
  await click(designer, [1.5, 0.5]);
  await designer.button("Select same look").click();
  await expect(chosen(page)).toContainText("3 lines");
  await ink(page, "Blue").click();
  const after = await saved(designer);
  expect(after.get("fill|g1/f:5,5")).toEqual(marks["fill|g1/f:5,5"]);
  const inks = Object.keys(marks).filter((key) => key.startsWith("line|")).map((key) => (after.get(key)!.look as LineLook).ink);
  expect(new Set(inks).size).toBe(1);
  expect(inks[0]).not.toBe("#cdc6b8");
  await page.keyboard.press("Control+z");
  expect(await saved(designer)).toEqual(new Map(Object.entries(marks)));
  await expect(chosen(page)).toContainText("3 lines");
});

test("a pull of a slider shows at once and is one step", async ({ designer, page }) => {
  await start(designer, { "symbol|g1/f:1,1": dot, "symbol|g1/f:2,1": dot });
  await page.keyboard.press("Control+a");
  const size = panel(page).getByRole("slider", { name: "Size" });
  const box = (await size.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  await page.mouse.down();
  const sizes = () => designer.sheet.locator('[data-key^="symbol|"] path, path[data-key^="symbol|"]').evaluateAll((all) => all.map((one) => (one as SVGPathElement).getBBox().width));
  const before = await sizes();
  for (const share of [0.5, 0.7, 0.9]) await page.mouse.move(box.x + box.width * share, box.y + box.height / 2);
  await expect.poll(async () => (await sizes()).every((one, i) => one > before[i]! * 1.2)).toBe(true);
  await page.mouse.up();
  await page.keyboard.press("Control+z");
  await expect(designer.button("Undo")).toBeDisabled();
  expect(await saved(designer)).toEqual(new Map(Object.entries({ "symbol|g1/f:1,1": dot, "symbol|g1/f:2,1": dot })));
});

test("a box takes what lies in it, Shift adds and takes out, and Delete and an undo do what they say", async ({ designer, page }) => {
  await start(designer, { "fill|g1/f:1,1": fill("#22335c"), "symbol|g1/f:2,1": dot, "symbol|g1/f:4,4": dot, "text|g1/f:2,2": text("5") });
  // The box begins on paint, which a drag does not move unless it is selected.
  await designer.drag([[1.1, 1.1], [2, 2], [2.9, 2.9]]);
  await expect(panel(page).getByRole("group", { name: "Select only" }).getByRole("button")).toHaveText(["1 fill", "1 symbol", "1 text"].sort(), { useInnerText: true });
  await click(designer, [4.5, 4.5], "Shift");
  await expect(chosen(page)).toContainText("4 marks");
  await click(designer, [1.5, 1.5], "Shift");
  await panel(page).getByRole("button", { name: "2 symbols" }).click();
  await expect(chosen(page)).toContainText("2 symbols");
  await page.keyboard.press("Delete");
  await expect(designer.message()).toHaveText("2 marks deleted");
  await designer.expectMarks(["fill|g1/f:1,1", "text|g1/f:2,2"]);
  await page.keyboard.press("Control+z");
  await expect(chosen(page)).toContainText("2 symbols");
  await designer.expectMarks(["fill|g1/f:1,1", "symbol|g1/f:2,1", "symbol|g1/f:4,4", "text|g1/f:2,2"]);
});

test("the keyboard finds a mark with the arrows, takes it with Enter, and moves and turns it", async ({ designer, page }) => {
  await start(designer, { "symbol|g1/f:2,1": { look: { shape: "chevron", ink: "auto", size: 0.4 } }, "fill|g1/f:2,1": fill("#cdc6b8") });
  await designer.sheet.focus();
  // The first arrow shows the cursor, on the first cell.
  for (const way of ["Right", "Right", "Right", "Down"]) await page.keyboard.press(`Arrow${way}`);
  await expect(designer.where()).toContainText("row 2 · column 3");
  await page.keyboard.press("Enter");
  await expect(chosen(page)).toContainText("1 symbol");
  // Now the arrows move the mark.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("r");
  expect(Object.fromEntries(await saved(designer))).toMatchObject({ "symbol|g1/f:3,2": { turn: 45 }, "fill|g1/f:2,1": {} });
  // Esc selects nothing, and the arrows move the cursor again.
  await page.keyboard.press("Escape");
  await expect(panel(page).getByRole("region", { name: "With the selection" })).toBeHidden();
});

test("a drag with Alt takes a mark off the grid, and the pointer shows what can be moved", async ({ designer, page }) => {
  await start(designer, { "text|g1/f:1,1": text("5"), "fill|g1/f:3,3": fill("#22335c") });
  const cursor = () => designer.sheet.locator(".cover").evaluate((cover) => getComputedStyle(cover).cursor);
  await designer.move([1.5, 1.5]);
  await expect.poll(cursor).toBe("move");
  // Paint is moved only once it is selected.
  await designer.move([3.5, 3.5]);
  await expect.poll(cursor).not.toBe("move");
  await click(designer, [3.5, 3.5]);
  await expect.poll(cursor).toBe("move");
  await designer.press([1.5, 1.5]);
  await page.keyboard.down("Alt");
  await designer.move([4, 1.5], [7.25, 1.75]);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  const [free] = [...(await saved(designer)).keys()].filter((key) => key.startsWith("text|"));
  expect(free).toMatch(/^text\|#\d+$|^text\|@/);
  await page.keyboard.press("Control+z");
  await designer.expectMarks(["fill|g1/f:3,3", "text|g1/f:1,1"]);
});

test("the pipette gives its colour to the text that is being edited", async ({ designer, page }) => {
  await start(designer, { "text|g1/f:1,1": text("5"), "fill|g1/f:3,3": fill("#7a2f5c") }, "t");
  await page.mouse.dblclick(...(await designer.at([1.5, 1.5])));
  await panel(page).getByRole("group", { name: "Ink" }).getByRole("button", { name: "Pipette" }).click();
  await click(designer, [3.5, 3.5]);
  await page.keyboard.type("6");
  await page.keyboard.press("Enter");
  expect((await saved(designer)).get("text|g1/f:1,1")).toMatchObject({ look: { ink: "#7a2f5c" }, text: "56" });
});
