import { expect, test, type Page } from "@playwright/test";
import {
  at,
  chooseTool,
  drag,
  newDesign,
  openDesigner,
  save,
  stage,
  waitForStableGrid,
  type Grid,
} from "./helpers";

const COLS = 7;
const ROWS = 5;

test.use({ viewport: { width: 1600, height: 1000 } });

async function setup(page: Page): Promise<Grid> {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  await chooseTool(page, "Text");
  return waitForStableGrid(page, COLS, ROWS);
}

const editor = (page: Page) => page.getByTestId("label-editor");

async function clickAt(page: Page, grid: Grid, x: number, y: number): Promise<void> {
  const point = at(grid, x, y);
  await page.mouse.click(point.x, point.y);
}

/** Checks that the text field is open, ready for typing, and holds the given text. */
async function expectEditing(page: Page, value: string): Promise<void> {
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue(value);
}

/** Checks that no text field is open, after giving a late one two frames to appear. */
async function expectNotEditing(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(editor(page)).toHaveCount(0);
}

async function retype(page: Page, text: string): Promise<void> {
  await page.keyboard.press("Control+A");
  await page.keyboard.type(text);
  await expect(editor(page)).toHaveValue(text);
}

async function place(page: Page, grid: Grid, x: number, y: number, text: string): Promise<void> {
  await clickAt(page, grid, x, y);
  await expectEditing(page, "");
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(stage(page).getByText(text, { exact: true })).toBeVisible();
}

/** The saved labels' text and position, in drawing order. */
async function savedLabels(page: Page, path: string): Promise<{ text: string; x: number; y: number }[]> {
  const { design } = await save(page, path);
  return design.start.labels.map(({ text, x, y }) => ({ text, x, y }));
}

test("a click away from new text only commits it, and the next click writes there", async ({ page }, info) => {
  const grid = await setup(page);
  await clickAt(page, grid, 1.5, 1.5);
  await expectEditing(page, "");
  await page.keyboard.type("first");
  // A click inside the field belongs to the field.
  await editor(page).click();
  await expectEditing(page, "first");

  await clickAt(page, grid, 4.5, 2.5);
  await expectNotEditing(page);
  const first = { text: "first", x: 1.5, y: 1.5 };
  expect(await savedLabels(page, info.outputPath("first.json"))).toEqual([first]);

  await clickAt(page, grid, 4.5, 2.5);
  await expectEditing(page, "");
  await page.keyboard.type("second");
  await clickAt(page, grid, 2.5, 3.5);
  await expectNotEditing(page);
  expect(await savedLabels(page, info.outputPath("second.json"))).toEqual([first, { text: "second", x: 4.5, y: 2.5 }]);

  // Each commit is one undo step, and the clicks that only committed add none.
  const undo = page.getByRole("button", { name: "Undo" });
  await undo.click();
  expect(await savedLabels(page, info.outputPath("undone.json"))).toEqual([first]);
  await undo.click();
  expect(await savedLabels(page, info.outputPath("empty.json"))).toEqual([]);
  await expect(undo).toBeDisabled();
});

test("a click on another label only commits the open one, and the next click edits it", async ({ page }, info) => {
  const grid = await setup(page);
  await place(page, grid, 1.5, 1.5, "alpha");
  await place(page, grid, 4.5, 2.5, "beta");

  await clickAt(page, grid, 1.5, 1.5);
  await expectEditing(page, "alpha");
  await retype(page, "gamma");
  await clickAt(page, grid, 4.5, 2.5);
  await expectNotEditing(page);
  expect(await savedLabels(page, info.outputPath("retyped.json"))).toEqual([
    { text: "gamma", x: 1.5, y: 1.5 },
    { text: "beta", x: 4.5, y: 2.5 },
  ]);

  await clickAt(page, grid, 4.5, 2.5);
  await expectEditing(page, "beta");

  // Clearing a label and clicking another removes the cleared one without opening the other.
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await expect(editor(page)).toHaveValue("");
  await clickAt(page, grid, 1.5, 1.5);
  await expectNotEditing(page);
  expect(await savedLabels(page, info.outputPath("cleared.json"))).toEqual([{ text: "gamma", x: 1.5, y: 1.5 }]);
  await clickAt(page, grid, 1.5, 1.5);
  await expectEditing(page, "gamma");
});

test("a click away from an empty field only closes it, over empty space or a label", async ({ page }, info) => {
  const grid = await setup(page);
  const undo = page.getByRole("button", { name: "Undo" });
  await clickAt(page, grid, 1.5, 1.5);
  await expectEditing(page, "");
  await clickAt(page, grid, 4.5, 2.5);
  await expectNotEditing(page);
  await expect(undo).toBeDisabled();

  await place(page, grid, 4.5, 2.5, "kept");
  await clickAt(page, grid, 1.5, 3.5);
  await expectEditing(page, "");
  await clickAt(page, grid, 4.5, 2.5);
  await expectNotEditing(page);
  expect(await savedLabels(page, info.outputPath("kept.json"))).toEqual([{ text: "kept", x: 4.5, y: 2.5 }]);
  await clickAt(page, grid, 4.5, 2.5);
  await expectEditing(page, "kept");
});

test("after Enter, Escape or a click outside the canvas, the next canvas click opens text at once", async ({ page }, info) => {
  const grid = await setup(page);
  await clickAt(page, grid, 1.5, 1.5);
  await expectEditing(page, "");
  await page.keyboard.type("one");
  await page.keyboard.press("Enter");
  await expectNotEditing(page);

  // Escape drops new text, and leaves a retyped label as it was.
  await clickAt(page, grid, 4.5, 1.5);
  await expectEditing(page, "");
  await page.keyboard.type("dropped");
  await page.keyboard.press("Escape");
  await expectNotEditing(page);
  await clickAt(page, grid, 1.5, 1.5);
  await expectEditing(page, "one");
  await retype(page, "changed");
  await page.keyboard.press("Escape");
  await expectNotEditing(page);
  await clickAt(page, grid, 1.5, 1.5);
  await expectEditing(page, "one");
  await page.keyboard.press("Escape");

  // Leaving for another control commits, so no canvas click is spent on that.
  await clickAt(page, grid, 2.5, 3.5);
  await expectEditing(page, "");
  await page.keyboard.type("two");
  await page.getByRole("textbox", { name: "Rules" }).click();
  await expectNotEditing(page);
  await clickAt(page, grid, 5.5, 3.5);
  await expectEditing(page, "");
  await page.keyboard.press("Escape");

  expect(await savedLabels(page, info.outputPath("labels.json"))).toEqual([
    { text: "one", x: 1.5, y: 1.5 },
    { text: "two", x: 2.5, y: 3.5 },
  ]);
});

test("no drag with the Text tool moves a label, while Select moves one and edits it on a double click", async ({ page }, info) => {
  const grid = await setup(page);
  await place(page, grid, 1.5, 1.5, "alpha");
  await place(page, grid, 4.5, 2.5, "beta");
  const placed = await savedLabels(page, info.outputPath("placed.json"));

  // While typing, a drag that starts on another label only commits.
  await clickAt(page, grid, 1.5, 1.5);
  await expectEditing(page, "alpha");
  await drag(page, [at(grid, 4.5, 2.5), at(grid, 5.5, 3.5)]);
  await expectNotEditing(page);
  expect(await savedLabels(page, info.outputPath("drag-other.json"))).toEqual(placed);

  // A drag that starts in the field selects text, even when it ends over another label.
  await clickAt(page, grid, 1.5, 1.5);
  await expectEditing(page, "alpha");
  const box = (await editor(page).boundingBox())!;
  await drag(page, [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }, at(grid, 4.5, 2.5)]);
  await expectEditing(page, "alpha");
  await page.keyboard.press("Enter");
  expect(await savedLabels(page, info.outputPath("drag-field.json"))).toEqual(placed);

  // With no field open, a drag from a label leaves it in place too.
  await drag(page, [at(grid, 1.5, 1.5), at(grid, 2.5, 3.5)]);
  expect(await savedLabels(page, info.outputPath("drag-label.json"))).toEqual(placed);

  // The same drag with Select moves the label.
  await chooseTool(page, "Select");
  await drag(page, [at(grid, 1.5, 1.5), at(grid, 2.5, 3.5)]);
  const moved = [{ text: "alpha", x: 2.5, y: 3.5 }, placed[1]];
  expect(await savedLabels(page, info.outputPath("moved.json"))).toEqual(moved);

  // Select still edits on a double click, and a click away from that field only commits as well.
  const beta = at(grid, 4.5, 2.5);
  await page.mouse.dblclick(beta.x, beta.y);
  await expectEditing(page, "beta");
  await retype(page, "delta");
  await clickAt(page, grid, 2.5, 3.5);
  await expectNotEditing(page);
  expect(await savedLabels(page, info.outputPath("edited.json"))).toEqual([
    moved[0],
    { text: "delta", x: 4.5, y: 2.5 },
  ]);
});
