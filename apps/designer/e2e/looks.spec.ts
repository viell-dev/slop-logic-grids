/** Copy a look: the look of a mark on the sheet for the next mark, for what is selected, and for a text that is edited. */
import type { Page } from "@playwright/test";
import type { Key, LineMark, Mark } from "../src/document/design";
import type { Point } from "../src/geometry/names";
import { expect, test, type Designer } from "./designer";
import { cage, dot, fill, panel, saved, STACK, start, text, thermometer } from "./marks";

const RED = "#c8452f";
const dashed = (...cells: string[]): LineMark => ({ ...(thermometer(...cells) as LineMark), look: { ink: RED, width: 0.1, dash: "dashed", ends: ["none", "arrow"] } });
const plain = (words: string): Mark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: words });
const red = { look: { ink: RED, size: 0.6, weight: 700, face: "sans" }, text: "9" } as Mark;
const button = (page: Page) => page.getByRole("button", { name: "Copy a look", exact: true });
const click = async (designer: Designer, point: Point, which: "left" | "right" = "left") =>
  designer.page.mouse.click(...(await designer.at(point)), { button: which });
const marksOf = async (designer: Designer): Promise<Record<Key, Mark>> => Object.fromEntries(await saved(designer));

test("a click while I is held takes up the tool and the look of a mark, and draws nothing", async ({ designer, page }) => {
  await start(designer, { ...STACK, "line|#5": dashed("1,4", "2,4"), "symbol|g1/e:4,4,W": dot }, "f");
  await page.keyboard.down("i");
  await designer.move([2.5, 4.5]);
  await expect(page.locator(".doing")).toHaveText("Draw like this line");
  await expect(designer.where()).toContainText("Line · 2 cells");
  // While I is held, each click takes another look.
  await click(designer, [4, 4.5]);
  await expect(designer.tool("Symbol")).toHaveAttribute("aria-pressed", "true");
  await click(designer, [2.5, 4.5]);
  await expect(designer.tool("Line")).toHaveAttribute("aria-pressed", "true");
  await expect(designer.message()).toHaveText("The next line looks like Line · 2 cells");
  await page.keyboard.up("i");
  await expect(page.locator(".doing")).toBeHidden();
  await designer.drag([[0.5, 0.5], [2.5, 0.5]]);
  const marks = await marksOf(designer);
  expect(Object.keys(marks)).toHaveLength(7);
  expect(Object.values(marks)).toContainEqual(dashed("0,0", "1,0", "2,0"));
});

test("the button copies one look, and the right button, Esc or another tool puts it away", async ({ designer, page }) => {
  await start(designer, { "fill|g1/f:1,1": fill("#2f9c95"), "area|#1": cage("3,1", "3,2") }, "f");
  await button(page).click();
  await expect(button(page)).toHaveAttribute("aria-pressed", "true");
  // Where there is no mark it waits for the next click.
  await click(designer, [5.5, 5.5]);
  await expect(designer.message()).toHaveText("There is no mark there");
  await click(designer, [1.5, 1.5]);
  await expect(button(page)).toHaveAttribute("aria-pressed", "false");
  await click(designer, [0.5, 4.5]);
  for (const leave of [() => click(designer, [3.5, 1.5], "right"), () => page.keyboard.press("Escape"), () => button(page).click(), () => page.keyboard.press("b")]) {
    await button(page).click();
    await expect(button(page)).toHaveAttribute("aria-pressed", "true");
    await leave();
    await expect(button(page)).toHaveAttribute("aria-pressed", "false");
  }
  await expect(designer.tool("Border")).toHaveAttribute("aria-pressed", "true");
  expect(await marksOf(designer)).toEqual({ "fill|g1/f:1,1": fill("#2f9c95"), "area|#1": cage("3,1", "3,2"), "fill|g1/f:0,4": fill("#2f9c95") });
});

test("the marks of that kind which are selected get the look in one step, and keep where they are and which way they point", async ({ designer, page }) => {
  const arrow = (look: object, turn: number): Mark => ({ look: { shape: "arrow", ink: "auto", size: 0.5, ...look }, turn }) as Mark;
  const before = {
    "line|#1": thermometer("0,0", "1,0"), "line|#2": thermometer("0,1", "1,1"), "line|#3": dashed("3,0", "4,0"),
    "symbol|g1/f:0,3": arrow({}, 90), "symbol|g1/f:3,3": arrow({ ink: RED, size: 0.8 }, 180),
  };
  await start(designer, before);
  await page.keyboard.press("Control+a");
  // What is clicked is one of the marks that are selected, so it becomes the look of the next line.
  await page.keyboard.down("i");
  await designer.move([4.5, 0.5]);
  await expect(page.locator(".doing")).toHaveText("Draw like this line");
  await page.keyboard.up("i");
  await page.keyboard.press("Escape");
  await designer.drag([[-0.4, -0.4], [2.2, 3.9]]);
  await page.keyboard.down("i");
  await designer.move([4.5, 0.5]);
  await expect(page.locator(".doing")).toHaveText("Give 2 lines this look");
  await click(designer, [4.5, 0.5]);
  await expect(designer.message()).toHaveText("2 lines look like Line · 2 cells");
  await click(designer, [3.5, 3.5]);
  await page.keyboard.up("i");
  await expect(designer.tool("Select")).toHaveAttribute("aria-pressed", "true");
  const lines = { ...before, "line|#1": dashed("0,0", "1,0"), "line|#2": dashed("0,1", "1,1") };
  expect(await marksOf(designer)).toEqual({ ...lines, "symbol|g1/f:0,3": arrow({ ink: RED, size: 0.8 }, 90) });
  await page.keyboard.press("Control+z");
  expect(await marksOf(designer)).toEqual(lines);
  await page.keyboard.press("Control+z");
  expect(await marksOf(designer)).toEqual(before);
});

test("a text that is edited gets the look of another, and typing goes on", async ({ designer, page }) => {
  const title = { look: { ink: RED, size: 0.8, weight: 700, face: "book" }, text: "T" } as Mark;
  await start(designer, { "text|g1/f:1,1": text("7"), "text|g1/f:3,1": title }, "t");
  await page.mouse.dblclick(...(await designer.at([1.5, 1.5])));
  await page.keyboard.type("i");
  await button(page).click();
  await click(designer, [3.5, 1.5]);
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText(/Selected\s*Text · 1 text/);
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  expect(await marksOf(designer)).toEqual({ "text|g1/f:1,1": { ...title, text: "7i2" }, "text|g1/f:3,1": title });
});

test("a run of digits goes on in the look of another, behind what was typed", async ({ designer, page }) => {
  await start(designer, { "text|g1/f:5,5": red }, "1");
  await panel(page).getByText("Continue in the next place").click();
  await click(designer, [0.5, 0.5]);
  await page.keyboard.type("12");
  await button(page).click();
  await click(designer, [5.5, 5.5]);
  await page.keyboard.type("34");
  await page.keyboard.press("Enter");
  expect(await marksOf(designer)).toEqual({
    "text|g1/f:0,0": plain("1"), "text|g1/f:1,0": plain("2"), "text|g1/f:2,0": { ...red, text: "3" }, "text|g1/f:3,0": { ...red, text: "4" }, "text|g1/f:5,5": red,
  });
});

test("holding I types nothing, also where it brings back the caret of a text", async ({ designer, page }) => {
  await start(designer, { "text|g1/f:5,5": red }, "1");
  await panel(page).getByText("Continue in the next place").click();
  await click(designer, [0.5, 0.5]);
  await page.keyboard.type("12");
  await designer.tool("Border").click();
  await page.keyboard.down("i");
  await click(designer, [5.5, 5.5]);
  // A key that is held comes again and again.
  for (let i = 0; i < 3; i++) await page.keyboard.down("i");
  await page.keyboard.up("i");
  await expect(designer.tool("Text")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("3");
  await page.keyboard.press("Enter");
  expect(await marksOf(designer)).toEqual({ "text|g1/f:0,0": plain("1"), "text|g1/f:1,0": plain("2"), "text|g1/f:2,0": { ...red, text: "3" }, "text|g1/f:5,5": red });
});

test("with the keyboard the arrows find the mark and Enter copies its look", async ({ designer, page }) => {
  await start(designer, { "area|#1": cage("1,1", "2,1") }, "b");
  await designer.sheet.focus();
  await page.keyboard.press("i");
  await expect(button(page)).toHaveAttribute("aria-pressed", "false");
  await button(page).click();
  await designer.sheet.focus();
  // The first arrow shows the cursor, in the first cell.
  for (const key of ["ArrowRight", "ArrowRight", "ArrowDown"]) await page.keyboard.press(key);
  await expect(designer.where()).toContainText("row 2 · column 2 · Area · 2 cells");
  await page.keyboard.press("Enter");
  await expect(designer.tool("Area")).toHaveAttribute("aria-pressed", "true");
  await expect(designer.message()).toContainText("The next area looks like");
});
