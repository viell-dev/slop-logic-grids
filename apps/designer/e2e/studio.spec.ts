import { readFile } from "node:fs/promises";
import type { Locator } from "@playwright/test";
import { expect, test } from "./designer";

const example = () => readFile(new URL("../../../docs/plans/example-design.json", import.meta.url), "utf8");

test("pans with the middle button, with Space and with the hand, and draws nothing", async ({ designer, page }) => {
  const from = await designer.view();
  await designer.drag([[1.5, 1.5], [2.5, 2]], "middle");
  const moved = await designer.view();
  expect([moved.left - from.left, moved.top - from.top]).toEqual([56, 28]);
  await page.keyboard.down("Space");
  await designer.drag([[2.5, 2], [1.5, 1.5]]);
  await page.keyboard.up("Space");
  expect(await designer.view()).toEqual(from);
  await page.keyboard.press("h");
  await expect(designer.tool("Hand")).toHaveAttribute("aria-pressed", "true");
  await designer.drag([[1.5, 1.5], [1.5, 2.5]]);
  expect((await designer.view()).top - from.top).toBe(56);
  await designer.expectMarks([]);
  await page.keyboard.press("Home");
  expect(await designer.view()).toEqual(from);
});

test("the wheel scrolls, and with Ctrl zooms where the pointer is", async ({ designer, page }) => {
  const from = await designer.view();
  await designer.move([2, 3]);
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await designer.view()).top).toBe(from.top - 100);
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, 60);
  await page.keyboard.up("Shift");
  await expect.poll(async () => (await designer.view()).left).toBe(from.left - 60);
  const pixel = await designer.at([2, 3]);
  await page.mouse.move(...pixel);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await designer.view()).zoom).toBeGreaterThan(1.1);
  const after = await designer.at([2, 3]);
  expect(after[0]).toBeCloseTo(pixel[0], 0);
  expect(after[1]).toBeCloseTo(pixel[1], 0);
  // The page itself is not zoomed.
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
});

test("Fit shows everything that is drawn and does not stretch a small grid", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 2, Rows: 2 });
  await page.keyboard.press("Control+0");
  expect((await designer.view()).zoom).toBeCloseTo(1.4);
  await page.keyboard.press("Home");
  await designer.drag([[-4.5, 0.5]]);
  await page.keyboard.press("Control+0");
  const sheet = (await designer.sheet.boundingBox())!;
  const left = (await designer.at([-5, 0]))[0] - sheet.x;
  const right = sheet.x + sheet.width - (await designer.at([2, 0]))[0];
  expect(left).toBeGreaterThan(0);
  expect(Math.abs(left - right)).toBeLessThan(2);
});

test("keys count from the moment a design is created", async ({ designer, page }) => {
  await designer.button("New").click();
  await page.getByRole("button", { name: "Create" }).evaluate((create: HTMLElement) => {
    create.click();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "F1", cancelable: true }));
  });
  await expect(page.getByRole("region", { name: "Help" })).toBeVisible();
});

test("plain keys belong to the title while it has the keyboard", async ({ designer, page }) => {
  await designer.drag([[0.5, 0.5]]);
  const title = page.getByRole("textbox", { name: "Title" });
  await title.click();
  await page.keyboard.type("half + home");
  await expect(title).toHaveValue("half + home");
  await expect(designer.tool("Fill")).toHaveAttribute("aria-pressed", "true");
  await designer.drag([[2.5, 0.5]]);
  await expect(title).not.toBeFocused();
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(title).toHaveValue("");
});

test("a long title covers none of the buttons beside it", async ({ designer, page }) => {
  const title = page.getByRole("textbox", { name: "Title" });
  for (const width of [1440, 1280, 1000]) {
    await page.setViewportSize({ width, height: 800 });
    await title.fill("M".repeat(100));
    const edges = async (one: Locator) => { const box = (await one.boundingBox())!; return [box.x, box.x + box.width] as const; };
    const [before, field, state, after] = await Promise.all([
      edges(designer.button("Redo")), edges(title), edges(page.locator(".title small")), edges(page.getByRole("group", { name: "Drawing" })),
    ]);
    expect(field[0]).toBeGreaterThanOrEqual(before[1]);
    expect(field[1] - field[0]).toBeGreaterThan(80);
    expect(state[1]).toBeLessThanOrEqual(after[0]);
  }
});

test("Save keeps what was typed in the title and the stroke that is being drawn", async ({ designer, page }) => {
  await page.getByRole("textbox", { name: "Title" }).click();
  await page.keyboard.type("Kept");
  const typed = await designer.save();
  expect(typed.name).toBe("Kept.json");
  expect(typed.text).toContain('"title": "Kept"');
  await designer.press([0.5, 0.5]);
  await designer.move([1.5, 0.5]);
  const held = await designer.save();
  // The stroke ends where it was saved.
  await designer.move([2.5, 0.5]);
  await page.mouse.up();
  expect(held.text).toContain('"fill|g1/f:1,0"');
  await designer.expectMarks(["fill|g1/f:0,0", "fill|g1/f:1,0"]);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

test("asks before it drops work that neither a file nor the browser has", async ({ designer, page }) => {
  await page.evaluate(() => { IDBFactory.prototype.open = () => { throw new DOMException("It is full.", "QuotaExceededError"); }; });
  await page.evaluate(() => { IDBDatabase.prototype.transaction = () => { throw new DOMException("It is full.", "QuotaExceededError"); }; });
  await designer.drag([[0.5, 0.5]]);
  await expect(page.getByText("Not saved")).toBeVisible();
  await expect(designer.message()).toHaveText("This browser does not keep the design, so save it as a file. It is full.");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.keyboard.press("Alt+n");
  await expect(page.getByRole("dialog")).toBeHidden();
  const asked = page.waitForEvent("dialog");
  void page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await designer.expectMarks(["fill|g1/f:0,0"]);
});

test("New does not make a grid of a size that is no size", async ({ designer, page }) => {
  await page.keyboard.press("Alt+n");
  const dialog = page.getByRole("dialog", { name: "New design" });
  for (const value of ["0", "101", "2.5", ""]) {
    await dialog.getByLabel("Columns", { exact: true }).fill(value);
    await expect(dialog.getByRole("button", { name: "Create" })).toBeDisabled();
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(designer.sheet).toBeVisible();
});

test("the example of the plan opens and saves unchanged", async ({ designer }) => {
  const text = await example();
  await designer.load(text);
  await expect(designer.message()).toHaveText("Opened puzzle.json");
  expect((await designer.save()).text).toBe(text);
});

test("a damaged file is refused with a reason and the open design stays", async ({ designer }) => {
  await designer.drag([[0.5, 0.5]]);
  for (const text of ["", "{", "[]", (await example()).replace('"triangle"', '"circle"').replace('"square"', '"circle"')]) {
    await designer.load(text);
    await expect(designer.message()).toContainText("was not opened");
  }
  await designer.expectMarks(["fill|g1/f:0,0"]);
});

test("help opens beside the drawing and the settings, follows the tool and shows every row", async ({ designer, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const help = page.getByRole("region", { name: "Help" });
  const panel = page.getByRole("complementary", { name: "Settings" });
  await expect(help).toBeHidden();
  await page.keyboard.press("F1");
  await expect(help.getByRole("heading", { level: 2 })).toHaveText("Fill");
  // The settings stay as wide as they were, between the sheet and help, and work while it is open.
  const boxes = async () => Promise.all([designer.sheet, panel, help].map(async (part) => (await part.boundingBox())!));
  await expect.poll(async () => (await boxes()).map(({ x, width }) => Math.round(x + width))).toEqual([742, 1022, 1440]);
  await panel.getByRole("button", { name: "Red", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Red", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(help.getByRole("listitem")).toHaveCount(14);
  await designer.drag([[0.5, 0.5]]);
  await designer.expectMarks(["fill|g1/f:0,0"]);
  await page.keyboard.press("b");
  await expect(help.getByRole("heading", { level: 2 })).toHaveText("Border");
  await expect(help.getByRole("listitem")).toHaveCount(7);
  await page.keyboard.press("h");
  await expect(help.getByRole("heading", { level: 2 })).toHaveText("Hand");
  // What is no tool has its rows too, and another tool brings its own again.
  await help.getByRole("button", { name: "Start and End" }).click();
  await expect(help.getByRole("heading", { level: 2 })).toHaveText("Start and End");
  await expect(help.getByRole("listitem")).toHaveCount(6);
  await expect(help.getByText("✓ Leave out of answer")).toBeVisible();
  await help.getByRole("button", { name: "Close" }).click();
  await expect(help).toBeHidden();
  // The question mark opens it and closes it, as the button at the top does.
  await designer.button("Help for Hand").click();
  await expect(help).toBeVisible();
  await designer.button("Help for Hand").click();
  await expect(help).toBeHidden();
});

test("help takes the place of the settings where a window has no room for both", async ({ designer, page }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await expect(designer.sheet).toBeVisible();
  await page.keyboard.press("F1");
  const help = page.getByRole("region", { name: "Help" });
  await expect.poll(async () => (await help.boundingBox())!.width).toBe(420);
  await expect(page.getByRole("complementary", { name: "Settings" })).toBeHidden();
  await help.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("complementary", { name: "Settings" })).toBeVisible();
});

test("help scrolls by itself, and the window stays where it is", async ({ designer, page }) => {
  await expect(designer.sheet).toBeVisible();
  await page.keyboard.press("t");
  await page.keyboard.press("F1");
  const help = page.getByRole("region", { name: "Help" });
  await expect(help.getByRole("heading", { level: 2 })).toHaveText("Text");
  await help.hover();
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 500);
  await expect.poll(() => help.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => [document.documentElement.scrollHeight, scrollY])).toEqual([await page.evaluate(() => innerHeight), 0]);
  // The way out stays in sight, and the rows of another tool begin at their top.
  await expect(help.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("g");
  await expect(help.getByRole("heading", { level: 2 })).toHaveText("Grid");
  await expect.poll(() => help.evaluate((element) => element.scrollTop)).toBe(0);
});

for (const [width, height, rail, toolset, panel] of [[1280, 720, 54, 168, 256], [1440, 900, 58, 184, 280], [2560, 1440, 58, 184, 280]] as const) {
  test(`the sheet takes the room that is left at ${width} × ${height}`, async ({ designer, page }) => {
    await page.setViewportSize({ width, height });
    const left = rail + toolset;
    await expect.poll(() => designer.sheet.boundingBox()).toEqual({ x: left, y: 44, width: width - left - panel, height: height - 44 - 26 });
    // Folded, the toolset gives all its room to the sheet and keeps no bar of its own.
    await page.getByRole("banner").getByRole("button", { name: "Toolset", exact: true }).click();
    await expect.poll(async () => (await designer.sheet.boundingBox())!.x).toBe(rail);
  });
}

test("no control is lost when the browser's letters are twice as large", async ({ designer, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // Some fonts are wider than others.
  await page.addStyleTag({ content: "html { font-size: 200%; } body, button, input { letter-spacing: 0.07em; }" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  for (const button of await page.getByRole("banner").getByRole("button").all()) await expect(button).toBeInViewport({ ratio: 1 });
  for (const tool of ["Fill", "Hand"]) await expect(designer.tool(tool)).toBeInViewport({ ratio: 1 });
  await expect(designer.button("White")).toBeInViewport({ ratio: 1 });
  // The toolset shows its pictures and keys, and says the names.
  await expect(page.getByRole("button", { name: "Given digit" })).toBeInViewport({ ratio: 1 });
  expect((await designer.sheet.boundingBox())!.width).toBeGreaterThan(400);
});
