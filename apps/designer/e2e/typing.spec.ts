/** Typing with Text through the browser's own keys, input methods and dead keys, and the clipboard. */
import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { DesignDocument } from "../src/document/document";
import { readDesign } from "../src/document/readFile";
import { toSheet } from "../src/geometry/fields";
import type { Point } from "../src/geometry/names";
import { pointOf } from "../src/geometry/shape";
import { expect, test, type Designer } from "./designer";

/** The texts drawn on the sheet, by the key of their mark, with a line break where a text wraps. */
const texts = (designer: Designer): Promise<Record<string, string>> =>
  designer.sheet.locator('[data-key^="text|"]').evaluateAll((marks) => Object.fromEntries(marks.map((mark) => {
    const lines = [...mark.querySelectorAll("tspan")].map((line) => line.textContent);
    return [(mark as SVGElement).dataset.key!.replace(/^text\|g1\//, ""), lines.length ? lines.join("\n") : mark.textContent ?? ""];
  })));

const expectTexts = (designer: Designer, wanted: Record<string, string>) => expect.poll(() => texts(designer)).toEqual(wanted);

const caretField = (page: Page) => page.getByLabel("Text at the caret");

/**
 * Text is chosen with One character per place, as the digit tools of the toolsets have it, and with Continue in the next
 * place switched on or left off.
 */
async function chooseText(designer: Designer, page: Page, continues = false): Promise<void> {
  await page.keyboard.press("t");
  await expect(designer.tool("Text")).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("One character per place").check();
  if (continues) await page.getByLabel("Continue in the next place").check();
}

/** A click on a cell puts the caret there, and the keys go to it. */
async function clickAt(designer: Designer, page: Page, column: number, row: number): Promise<void> {
  await designer.drag([[column + 0.5, row + 0.5]]);
  await expect(caretField(page)).toBeFocused();
}

test("types where a click puts the caret, the cell keeps its digit, and Enter ends the typing", async ({ designer, page }) => {
  await chooseText(designer, page);
  await designer.move([1.5, 1.5]);
  await expect(caretField(page)).not.toBeFocused();
  await clickAt(designer, page, 1, 1);
  // What is typed after the digit is ignored, and is no shortcut either.
  await page.keyboard.type("1f");
  await expectTexts(designer, { "f:1,1": "1" });
  await expect(designer.tool("Text")).toHaveAttribute("aria-pressed", "true");
  await expect(designer.message()).toContainText("keeps its character");
  await page.keyboard.press("Enter");
  await expect(caretField(page)).not.toBeFocused();
  // The letters are shortcuts again.
  await page.keyboard.press("f");
  await expect(designer.tool("Fill")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+z");
  await expectTexts(designer, {});
});

test("with Continue types one digit to a cell, and each is a step of its own", async ({ designer, page }) => {
  await chooseText(designer, page, true);
  await clickAt(designer, page, 1, 1);
  await page.keyboard.type("123");
  await expectTexts(designer, { "f:1,1": "1", "f:2,1": "2", "f:3,1": "3" });
  await page.keyboard.press("Control+z");
  await expectTexts(designer, { "f:1,1": "1", "f:2,1": "2" });
  await expect(designer.where()).toContainText("row 2 · column 2 · “1”");
});

test("every key is text while the caret shows, and Esc ends the typing", async ({ designer, page }) => {
  await chooseText(designer, page, true);
  await clickAt(designer, page, 0, 0);
  await page.keyboard.type("fb");
  await expectTexts(designer, { "f:0,0": "f", "f:1,0": "b" });
  await expect(designer.tool("Text")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await page.keyboard.press("f");
  await expect(designer.tool("Fill")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("t");
  await clickAt(designer, page, 0, 0);
  await page.keyboard.type("x");
  await expectTexts(designer, { "f:0,0": "x", "f:1,0": "b" });
});

test("a click elsewhere moves the caret there, and with Continue a drag out of a cell turns the way, also slantwise", async ({ designer, page }) => {
  await chooseText(designer, page, true);
  await clickAt(designer, page, 2, 0);
  await page.keyboard.type("4");
  await clickAt(designer, page, 0, 3);
  await page.keyboard.type("9");
  await expectTexts(designer, { "f:2,0": "4", "f:0,3": "9" });
  await designer.drag([[2.5, 0.5], [2.5, 0.9], [2.5, 1.4]]);
  await page.keyboard.type("56");
  await expectTexts(designer, { "f:2,0": "5", "f:2,1": "6", "f:0,3": "9" });
  await designer.drag([[4.5, 0.5], [4.8, 0.8], [5.1, 1.1]]);
  await page.keyboard.type("78");
  await expectTexts(designer, { "f:2,0": "5", "f:2,1": "6", "f:0,3": "9", "f:4,0": "7", "f:5,1": "8" });
});

test("the arrow keys and Enter put the caret down where the pointer is", async ({ designer, page }) => {
  await chooseText(designer, page);
  await designer.move([3.5, 2.5]);
  await designer.sheet.focus();
  await page.keyboard.press("ArrowRight");
  await expect(caretField(page)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("8");
  await expectTexts(designer, { "f:4,2": "8" });
});

test("a setting keeps the keys while the pointer rests on the sheet", async ({ designer, page }) => {
  // Each slider is named by its label, not only the value beside it.
  await page.keyboard.press("b");
  await expect(page.getByRole("slider", { name: "Width" })).toHaveAttribute("aria-valuetext", "0.10 cell");
  await chooseText(designer, page);
  await clickAt(designer, page, 1, 1);
  const size = page.getByRole("slider", { name: "Size" });
  await size.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(size).toBeFocused();
  await expect(size).toHaveValue("0.7");
});

test("writes what an input method composes once it has finished", async ({ designer, page }) => {
  await chooseText(designer, page, true);
  await clickAt(designer, page, 0, 2);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "k", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "か", selectionStart: 1, selectionEnd: 1 });
  await expectTexts(designer, { "f:0,2": "か" });
  await cdp.send("Input.insertText", { text: "かな" });
  await expectTexts(designer, { "f:0,2": "か", "f:1,2": "な" });
  await page.keyboard.type("1");
  await expectTexts(designer, { "f:0,2": "か", "f:1,2": "な", "f:2,2": "1" });
  await page.keyboard.press("Control+z");
  await expectTexts(designer, { "f:0,2": "か", "f:1,2": "な" });
});

test("a dead key waits for the letter it accents", async ({ designer, page }) => {
  await chooseText(designer, page);
  await clickAt(designer, page, 0, 0);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Dead", code: "BracketRight", windowsVirtualKeyCode: 229 });
  await cdp.send("Input.imeSetComposition", { text: "´", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Dead", code: "BracketRight", windowsVirtualKeyCode: 229 });
  await cdp.send("Input.insertText", { text: "é" });
  await expectTexts(designer, { "f:0,0": "é" });
  await expect(designer.tool("Text")).toHaveAttribute("aria-pressed", "true");
});

test("longer text waits at its place until Enter writes it", async ({ designer, page }) => {
  await chooseText(designer, page);
  await page.getByLabel("One character per place").uncheck();
  await clickAt(designer, page, 1, 1);
  await page.keyboard.type("Hi there");
  await designer.move([4.5, 4.5]);
  await page.keyboard.press("Enter");
  // It wraps to fit the cell.
  await expectTexts(designer, { "f:1,1": "Hi\nthere" });
  await page.keyboard.press("Control+z");
  await expectTexts(designer, {});
});

test("Ctrl+A takes the text that is edited, and what is typed next replaces it", async ({ designer, page }) => {
  await chooseText(designer, page);
  await clickAt(designer, page, 1, 0);
  await page.keyboard.type("5");
  await clickAt(designer, page, 0, 0);
  await page.keyboard.type("4");
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await page.mouse.dblclick(...(await designer.at([0.5, 0.5])));
  const taken = designer.sheet.locator(".taken");
  await page.keyboard.press("Control+a");
  await expect(taken).toBeVisible();
  await page.keyboard.type("12");
  await expect(taken).toBeHidden();
  await expectTexts(designer, { "f:0,0": "12", "f:1,0": "5" });
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("7");
  await page.keyboard.press("Enter");
  await expectTexts(designer, { "f:0,0": "7", "f:1,0": "5" });
});

test("a paste fills a line for each line, and is one step", async ({ designer, page }) => {
  await chooseText(designer, page);
  await clickAt(designer, page, 0, 0);
  await caretField(page).evaluate((field) => {
    const data = new DataTransfer();
    data.setData("text/plain", "12\n 3\n");
    field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expectTexts(designer, { "f:0,0": "1", "f:1,0": "2", "f:1,1": "3" });
  await page.keyboard.press("Control+z");
  await expectTexts(designer, {});
});

test("the right button erases the texts it passes", async ({ designer, page }) => {
  await chooseText(designer, page, true);
  await clickAt(designer, page, 0, 3);
  await page.keyboard.type("000");
  await expectTexts(designer, { "f:0,3": "0", "f:1,3": "0", "f:2,3": "0" });
  await designer.drag([[1.5, 3.5], [2.5, 3.5]], "right");
  await expectTexts(designer, { "f:0,3": "0" });
});

test("a text in Auto takes the ink that shows on a new paint, and keeps its element", async ({ designer, page }) => {
  await chooseText(designer, page);
  await clickAt(designer, page, 0, 0);
  await page.keyboard.type("5");
  await page.keyboard.press("Escape");
  // A mark of one shape is that shape, and a mark of several is a group of them.
  const text = designer.sheet.locator(':is(text[data-key="text|g1/f:0,0"], [data-key="text|g1/f:0,0"] text)');
  const before = await text.getAttribute("fill");
  await text.evaluate((element) => element.setAttribute("data-kept", ""));
  await page.keyboard.press("f");
  await designer.drag([[0.5, 0.5]]);
  await expect(text).not.toHaveAttribute("fill", before!);
  // The browser need not lay the text out again.
  await expect(text).toHaveAttribute("data-kept", "");
});

test("help draws the texts of its pictures at their own size", async ({ designer, page }) => {
  await expect(designer.sheet).toBeVisible();
  await page.keyboard.press("t");
  await page.keyboard.press("F1");
  const help = page.getByRole("region", { name: "Help" });
  await expect(help.getByRole("heading", { level: 2 })).toHaveText("Text");
  const digit = help.locator("svg.frame text[font-size]").first();
  await expect(digit).toHaveCSS("font-size", `${await digit.getAttribute("font-size")}px`);
});

test("texts are saved and come back with the file", async ({ designer, page }) => {
  await chooseText(designer, page);
  await clickAt(designer, page, 0, 0);
  await page.keyboard.type("7");
  await page.keyboard.press("Escape");
  const { text } = await designer.save();
  expect(text).toContain('"text|g1/f:0,0"');
  await designer.create("Squares", {});
  await expectTexts(designer, {});
  await designer.load(text);
  await expectTexts(designer, { "f:0,0": "7" });
});

test("25 givens and the boxes of a 9 × 9 grid take at most 60 actions from New", async ({ designer, page }) => {
  // An action is a click, a drag or a key. Each given takes a click and its digit, and Esc ends the typing at the end.
  let actions = 0;
  const act = async (run: () => Promise<unknown>) => {
    actions += 1;
    await run();
  };
  await act(() => designer.button("New").click());
  await act(() => page.getByRole("dialog", { name: "New design" }).getByRole("button", { name: "Create" }).click());
  await act(() => page.keyboard.press("t"));
  // Where the givens stand, row by row, and what they are. Not a puzzle.
  const givens = ["1:5 4:3 7:8", "0:2 5:9 8:1", "2:7 4:5 6:4", "3:6 5:2", "0:4 4:1 8:9", "3:8 5:5", "2:1 4:9 6:6", "0:6 3:4 8:7", "1:9 4:2 7:3"];
  const wanted: Record<string, string> = {};
  for (const [row, line] of givens.entries()) {
    for (const given of line.split(" ")) {
      const [column, digit] = given.split(":") as [string, string];
      await act(() => clickAt(designer, page, Number(column), row));
      await act(() => page.keyboard.type(digit));
      wanted[`f:${column},${row}`] = digit;
    }
  }
  await expectTexts(designer, wanted);
  expect(Object.keys(wanted)).toHaveLength(25);
  await act(() => page.keyboard.press("Escape"));
  await act(() => page.keyboard.press("b"));
  for (const [from, to] of [[[3, 0], [3, 9]], [[6, 0], [6, 9]], [[0, 3], [9, 3]], [[0, 6], [9, 6]]] as [Point, Point][]) {
    await act(() => designer.drag([from, to]));
  }
  await expect.poll(async () => (await designer.marks()).filter((key) => key.startsWith("border|")).length).toBe(36);
  expect(actions).toBeLessThanOrEqual(60);
});

test("two totals go into the pieces of a cut cell, the one behind first", async ({ designer, page }) => {
  await page.keyboard.press("b");
  await page.keyboard.down("Shift");
  await designer.drag([[1, 1], [1.5, 1.5], [2, 2]]);
  await page.keyboard.up("Shift");
  await chooseText(designer, page, true);
  await page.getByLabel("One character per place").uncheck();
  await designer.drag([[1.3, 1.7]]);
  await expect(caretField(page)).toBeFocused();
  await page.keyboard.type("16");
  await page.keyboard.press("Enter");
  await page.keyboard.type("7");
  await page.keyboard.press("Enter");
  await expectTexts(designer, { "p:1,1,4-7": "16", "p:1,1,0-3": "7" });
});

test("clues go into the clue blocks of all three directions of a triangle grid", async ({ designer, page }) => {
  const text = await readFile(new URL("../examples/gaps-and-clues.json", import.meta.url), "utf8");
  await designer.load(text, "gaps-and-clues.json");
  await expect(designer.message()).toHaveText("Opened gaps-and-clues.json");
  await page.keyboard.press("Control+0");
  await page.keyboard.press("t");
  const document = new DesignDocument(readDesign(text));
  const wanted: Record<string, string> = {};
  for (const [id, clue] of [["g2.rows", "4"], ["g2.up", "7"], ["g2.down", "9"]] as const) {
    const field = document.fields.get(id)!;
    const [cell] = [...field.cells].sort();
    await designer.drag([toSheet(field, pointOf(field.lattice, cell!))]);
    await page.keyboard.type(clue);
    await page.keyboard.press("Enter");
    wanted[`text|${cell}`] = clue;
  }
  await expect.poll(() => designer.sheet.locator('[data-key^="text|g2."]').evaluateAll((marks) =>
    Object.fromEntries(marks.map((mark) => [(mark as SVGElement).dataset.key!, mark.textContent])))).toEqual(wanted);
});

test("Shift for a capital letter leaves the caret where the run is", async ({ designer, page }) => {
  await chooseText(designer, page, true);
  await clickAt(designer, page, 0, 0);
  await page.keyboard.type("a");
  await page.keyboard.press("Shift+B");
  await page.keyboard.type("c");
  await expectTexts(designer, { "f:0,0": "a", "f:1,0": "B", "f:2,0": "c" });
});

test("a title being typed stays while the pointer is on the sheet, and a press of Text takes the keys from it", async ({ designer, page }) => {
  await page.keyboard.press("t");
  const title = page.getByLabel("Title");
  await title.click();
  await page.keyboard.type("Name");
  await designer.move([1.5, 1.5], [2.5, 1.5]);
  await expect(title).toHaveValue("Name");
  await designer.drag([[2.5, 1.5]]);
  await page.keyboard.type("3");
  await expectTexts(designer, { "f:2,1": "3" });
  await expect(title).toHaveValue("Name");
});

test("the arrows go on along the line while the sheet moves to show the caret, and typing keeps it in view", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 30, Rows: 3 });
  await chooseText(designer, page, true);
  await clickAt(designer, page, 0, 0);
  await page.keyboard.down("Control");
  for (let step = 0; step < 8; step++) await page.mouse.wheel(0, -120);
  await page.keyboard.up("Control");
  for (let step = 0; step < 12; step++) await page.keyboard.press("ArrowRight");
  await page.keyboard.type("12345678");
  await expectTexts(designer, Object.fromEntries([..."12345678"].map((digit, i) => [`f:${12 + i},0`, digit])));
  const [field, sheet] = await Promise.all([caretField(page).boundingBox(), designer.sheet.boundingBox()]);
  expect(field!.x).toBeLessThan(sheet!.x + sheet!.width);
});

test("Esc drops a press, and letting go puts no caret down", async ({ designer, page }) => {
  await chooseText(designer, page, true);
  await designer.press([0.5, 1.5]);
  await designer.move([1.5, 1.5], [2.5, 1.5]);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(designer.message()).toHaveText("Drag dropped");
  await expect(caretField(page)).not.toBeFocused();
  await page.keyboard.type("3");
  await expectTexts(designer, {});
});

test("a press while an input method composes writes what it has once, where it was composed", async ({ designer, page }) => {
  await chooseText(designer, page);
  await clickAt(designer, page, 0, 2);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "か", selectionStart: 1, selectionEnd: 1 });
  await expectTexts(designer, { "f:0,2": "か" });
  await clickAt(designer, page, 3, 2);
  await page.keyboard.type("1");
  await expectTexts(designer, { "f:0,2": "か", "f:3,2": "1" });
});

test("where the caret is gets announced once the arrows have moved it, and not when a click puts it down", async ({ designer, page }) => {
  await chooseText(designer, page);
  await clickAt(designer, page, 1, 1);
  const where = page.locator("#where");
  await expect(where).toHaveAttribute("aria-live", "off");
  await page.keyboard.press("ArrowRight");
  await expect(where).toHaveAttribute("aria-live", "polite");
  await designer.drag([[4.5, 4.5]]);
  await expect(where).toHaveAttribute("aria-live", "off");
});

test("Ctrl and a click right after typing on a side start a second text there", async ({ designer, page }) => {
  await chooseText(designer, page);
  await designer.move([3.03, 1.5]);
  await expect(designer.where()).toContainText("right side of row 2 · column 3");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.type("1");
  await page.keyboard.down("Control");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up("Control");
  await page.keyboard.type("5");
  await expectTexts(designer, { "e:3,1,W": "1", "e:3,1,W~1": "5" });
});

test("a long text runs on over the next cells, also upwards, and Free lands beside the grid", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 5, Rows: 5 });
  await chooseText(designer, page);
  const single = page.getByLabel("One character per place");
  await page.getByRole("group", { name: "Long texts" }).getByRole("radio", { name: "Run on" }).check();
  await expect(single).not.toBeChecked();
  await designer.drag([[0.5, 1.5]]);
  await page.keyboard.type("Alexander Samson");
  await page.keyboard.press("Enter");
  // Its letters begin at the edge of the first cell, and it goes on over more than three others.
  const word = designer.sheet.locator("[data-key='text|g1/f:0,1']");
  await expect(word).toHaveText("Alexander Samson");
  const [left] = await designer.at([0, 1]);
  const [right] = await designer.at([4, 1]);
  const box = (await word.boundingBox())!;
  expect(box.x).toBeGreaterThan(left);
  expect(box.x).toBeLessThan(left + (right - left) / 16);
  expect(box.x + box.width).toBeGreaterThan(right);

  await page.getByRole("slider", { name: "Turn" }).fill("-90");
  await page.getByRole("group", { name: "Lands on" }).getByRole("radio", { name: "Free" }).check();
  await designer.drag([[-1.5, 4.5]]);
  await page.keyboard.type("Going up");
  await page.keyboard.press("Enter");
  const upwards = designer.sheet.locator("[data-key^='text|#']");
  await expect(upwards).toHaveText("Going up");
  const up = (await upwards.boundingBox())!;
  const [, bottom] = await designer.at([-1.5, 4.5]);
  expect(Math.abs(up.y + up.height - bottom)).toBeLessThan(4);
  expect(up.height).toBeGreaterThan(2 * up.width);

  // Select takes it by its far end, where it lies on another cell.
  await page.keyboard.press("v");
  await designer.drag([[3.5, 1.5]]);
  await page.getByRole("group", { name: "Long texts" }).getByRole("radio", { name: "Shrink" }).check();
  // While the text is drawn anew it has no box.
  await expect.poll(async () => (await word.boundingBox())?.width ?? Infinity).toBeLessThan((right - left) / 4);
  const { looks, start } = JSON.parse((await designer.save()).text) as { looks: Record<string, { runsOn?: true }>; start: Record<string, { look: string; text: string }> };
  expect(Object.values(start).map(({ look, text }) => [text, looks[look]!.runsOn])).toEqual([["Going up", true], ["Alexander Samson", undefined]]);
});
