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

const copyWords = async (page: Page, words: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((text) => navigator.clipboard.writeText(text), words);
};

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

test("Ctrl+C and Ctrl+V put a copy where the pointer is, Ctrl+X takes the marks along, also to another design", async ({ designer, page }) => {
  await start(designer, STACK);
  await designer.drag([[0.2, 0.2], [1.5, 1.5], [4.5, 3]]);
  await expect(chosen(page)).toContainText("4 marks");
  await page.keyboard.press("Control+c");
  await expect(designer.message()).toHaveText("4 marks copied");
  await designer.move([2.5, 4.5]);
  await page.keyboard.press("Control+v");
  await expect(designer.message()).toHaveText("4 marks pasted");
  // The file numbers areas and lines in their order.
  const { "line|#2": line, ...others } = STACK;
  const copies = { "fill|g1/f:2,4": fill("#ffe08a"), "area|#2": cage("2,4", "2,5"), "line|#4": thermometer("2,4", "3,4", "4,4"), "text|g1/f:2,4": text("5") };
  expect(Object.fromEntries(await saved(designer))).toEqual({ ...others, "line|#3": line, ...copies });
  // The copies are what is selected, and the cut takes them out again.
  await page.keyboard.press("Control+x");
  await expect(designer.message()).toHaveText("4 marks cut");
  await designer.expectMarks(Object.keys(STACK));
  // Another design takes them too. This one is not saved, so opening it asks.
  page.once("dialog", (dialog) => dialog.accept());
  await start(designer, {});
  await designer.move([0.5, 0.5]);
  await page.keyboard.press("Control+v");
  await designer.expectMarks(["fill|g1/f:0,0", "area|#1", "line|#2", "text|g1/f:0,0"]);
  await page.keyboard.press("Control+z");
  await designer.expectMarks([]);
});

test("a paste says what it has no place for, and that the clipboard has no marks", async ({ designer, page }) => {
  await start(designer, { "symbol|g1/f:1,1": dot });
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  await designer.load(writeDesign(newDesign({ kind: "triangle", side: 2 })));
  await expect(designer.message()).toContainText("Opened");
  await page.keyboard.press("Control+v");
  await expect(designer.message()).toHaveText("There is no grid here that these marks fit on");
  await copyWords(page, "only words");
  await page.keyboard.press("Control+v");
  await expect(designer.message()).toHaveText("There are no marks on the clipboard");
});

test("Ctrl+V puts words into a text, and marks on the sheet with any tool, which takes up Select", async ({ designer, page }) => {
  await start(designer, { "text|g1/f:1,1": text("12") });
  await copyWords(page, "34");
  await page.mouse.dblclick(...(await designer.at([1.5, 1.5])));
  await page.keyboard.press("Control+v");
  await page.keyboard.press("Enter");
  const first = { "text|g1/f:1,1": text("1234") };
  expect(Object.fromEntries(await saved(designer))).toEqual(first);
  await page.keyboard.press("Control+c");
  // The caret waits with words of its own, which are written before the marks come.
  await page.keyboard.press("t");
  await click(designer, [3.5, 1.5]);
  await page.keyboard.type("5");
  await designer.move([2.5, 4.5]);
  await page.keyboard.press("Control+v");
  await expect(chosen(page)).toHaveText(/Selected\s*Select · 1 text/);
  const after = Object.fromEntries(await saved(designer));
  expect(after).toMatchObject({ ...first, "text|g1/f:3,1": { text: "5" }, "text|g1/f:2,4": text("1234") });
  expect(Object.keys(after)).toHaveLength(3);
});

test("Ctrl copies during a drag, also where it is pressed on the way, and Duplicate puts a copy beside", async ({ designer, page }) => {
  await start(designer, { "symbol|g1/f:1,1": dot });
  await designer.press([1.5, 1.5]);
  await designer.move([2, 2], [3.5, 3.5]);
  await designer.expectMarks(["symbol|g1/f:3,3"]);
  await page.keyboard.down("Control");
  await designer.expectMarks(["symbol|g1/f:1,1", "symbol|g1/f:3,3"]);
  await page.keyboard.up("Control");
  await designer.expectMarks(["symbol|g1/f:3,3"]);
  await page.keyboard.down("Control");
  await page.mouse.up();
  await page.keyboard.up("Control");
  await designer.expectMarks(["symbol|g1/f:1,1", "symbol|g1/f:3,3"]);
  // The copy is selected now. It is one step, and so is each copy of Duplicate.
  await designer.button("Duplicate").click();
  await page.keyboard.press("Control+d");
  await designer.expectMarks(["symbol|g1/f:1,1", "symbol|g1/f:3,3", "symbol|g1/f:4,3", "symbol|g1/f:5,3"]);
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  await designer.expectMarks(["symbol|g1/f:1,1"]);
});

test("Bring forward and Send back change what is drawn on top, and what a click takes", async ({ designer, page }) => {
  const route: Mark = { look: { ink: "#c8452f", width: 0.3, dash: "solid", ends: ["none", "none"] }, runs: [["g1/f:2,0", "g1/f:2,1", "g1/f:2,2"]] };
  await start(designer, { "line|#1": thermometer("1,1", "2,1", "3,1"), "line|#2": route, "text|g1/f:2,1": text("5") });
  const order = () => designer.sheet.locator("[data-key]").evaluateAll((all) => [...new Set(all.map((one) => (one as SVGElement).dataset.key))]);
  await expect.poll(order).toEqual(["line|#1", "line|#2", "text|g1/f:2,1"]);
  await click(designer, [3.5, 1.5]);
  await designer.button("Bring forward").click();
  await expect.poll(order).toEqual(["line|#2", "line|#1", "text|g1/f:2,1"]);
  await page.keyboard.press("PageUp");
  await expect.poll(order).toEqual(["line|#2", "text|g1/f:2,1", "line|#1"]);
  await page.keyboard.press("PageUp");
  await expect(designer.message()).toHaveText("Nothing lies over it");
  await page.keyboard.press("Escape");
  await click(designer, [2.5, 1.5]);
  await expect(here(page)).toHaveText([/Line.*bulb/, /Text “5”/, /Line/]);
  for (let i = 0; i < 2; i++) await designer.button("Send back").click();
  await expect.poll(order).toEqual(["line|#1", "line|#2", "text|g1/f:2,1"]);
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  await expect(designer.message()).toHaveText("Nothing lies under it");
});

test("the marks on one place stand side by side or lie over each other, and one that comes does as they do", async ({ designer, page }) => {
  await start(designer, { "symbol|g1/f:1,1": dot, "text|g1/f:1,1": text("3"), "text|g1/f:4,4": text("8") });
  const middle = (key: Key) => designer.sheet.locator(`[data-key="${key}"]`).first().evaluate((one) => { const { left, right } = one.getBoundingClientRect(); return (left + right) / 2; });
  const apart = async () => (await middle("text|g1/f:1,1")) - (await middle("symbol|g1/f:1,1"));
  await click(designer, [4.5, 4.5]);
  await expect(panel(page).getByRole("group", { name: "On one place" })).toBeHidden();
  await click(designer, [1.5, 1.5]);
  await expect(panel(page).getByRole("radio", { name: "Over each other" })).toBeChecked();
  await expect.poll(apart).toBeLessThan(2);
  await panel(page).getByText("Side by side", { exact: true }).click();
  await expect.poll(apart).toBeGreaterThan(10);
  expect((await saved(designer)).get("symbol|g1/f:1,1")).toMatchObject({ share: "beside" });
  // A second text that is typed there stands in the row too.
  await page.keyboard.press("t");
  await page.keyboard.down("Control");
  await page.mouse.click(...(await designer.at([1.5, 1.5])));
  await page.keyboard.up("Control");
  await page.keyboard.type("4");
  await page.keyboard.press("Enter");
  expect((await saved(designer)).get("text|g1/f:1,1~1")).toMatchObject({ text: "4", share: "beside" });
  expect((await middle("text|g1/f:1,1~1")) - (await middle("text|g1/f:1,1"))).toBeGreaterThan(5);
});
