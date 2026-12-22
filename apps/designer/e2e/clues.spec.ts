import { newDesign } from "../src/document/newDesign";
import { writeDesign } from "../src/document/writeFile";
import { halfName, type Point } from "../src/geometry/names";
import { expect, test, type Designer } from "./designer";
import { fill, text } from "./marks";

/** A grid of 4 × 4 squares with Grid chosen. Sheet points are in cells. */
async function start(designer: Designer) {
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await designer.page.keyboard.press("g");
}

/** A point so many pixels out from another one, whatever the zoom. */
async function off(designer: Designer, [x, y]: Point, [dx, dy]: Point, pixels: number): Promise<Point> {
  const { zoom } = await designer.view();
  const cells = pixels / (56 * zoom);
  return [x + dx * cells, y + dy * cells];
}
/** The tab above the grid, beyond the ticks that open gaps, and the grip on the outer edge of clues there. */
const tab = (designer: Designer) => off(designer, [2, 0], [0, -1], 47);
const grip = (designer: Designer, depth: number) => off(designer, [2, -0.12 - depth], [0, -1], 11);

interface File {
  grids: Record<string, { depth?: number; slot?: number; gap?: number; shifts?: boolean; cells?: number[][] }>;
  looks: Record<string, { backingPaint?: unknown }>;
  start: Record<string, { look: string; text?: string; from?: number }>;
}
const saved = async (designer: Designer) => JSON.parse((await designer.save()).text) as File;

test("a tab pulls clues out of a side, and the panel sets them and takes them away", async ({ designer, page }) => {
  await start(designer);
  const panel = page.getByRole("complementary", { name: "Settings" });
  await expect(panel).toContainText("Pull the + clues tab on a side of the grid");
  const [x, y] = await tab(designer);
  await designer.press([x, y]);
  await expect(page.locator(".doing")).toHaveText("Columns, top: 1 slot");
  await designer.move([x, y - 1], [x, y - 2]);
  await expect(page.locator(".doing")).toHaveText("Columns, top: 3 slots");
  await page.mouse.up();
  const listed = panel.getByRole("button", { name: "Columns, top 3 slots" });
  await expect(listed).toHaveAttribute("aria-pressed", "true");

  // The slots are places like any other: one in use in the middle keeps it from going.
  await panel.getByLabel("Clues make room").uncheck();
  await expect(designer.message()).toHaveText("Every slot stays where it is");
  await page.keyboard.press("t");
  await designer.drag([[3.5, -1.62]]);
  await page.keyboard.type("7");
  await designer.tool("Grid").click();
  const outer = await grip(designer, 3);
  await designer.press(outer);
  await designer.move([outer[0], outer[1] + 3]);
  await expect(page.locator(".doing")).toHaveText("Columns, top: 2 slots, all in use");
  await page.mouse.up();
  await panel.getByRole("button", { name: "One slot less" }).click();
  await expect(designer.message()).toHaveText("Slot 2 is in use");
  await panel.getByRole("button", { name: "One slot more" }).click();
  await panel.getByLabel("Length of a slot").fill("1.5");
  await panel.getByLabel("Length of a slot").press("Enter");
  await panel.getByLabel("Gap to the grid").fill("9");
  await panel.getByLabel("Gap to the grid").press("Enter");
  await expect(panel.getByLabel("Gap to the grid")).toHaveValue("4");
  expect((await saved(designer)).grids["g1.top"]).toMatchObject({ depth: 3, slot: 1.5, gap: 4, shifts: false });

  await panel.getByRole("button", { name: "Add clues: Rows, left" }).click();
  await expect(panel.getByRole("button", { name: "Rows, left 1 slot" })).toHaveAttribute("aria-pressed", "true");
  await panel.getByRole("button", { name: "Columns, top 3 slots" }).click();
  await panel.getByRole("button", { name: "Remove Columns, top" }).click();
  await expect(designer.message()).toHaveText("Columns, top taken away, with 1 mark. Undo brings it back");
  const left = await saved(designer);
  expect([Object.keys(left.grids), left.start]).toEqual([["g1", "g1.left"], {}]);
  await page.keyboard.press("Control+z");
  expect(Object.keys((await saved(designer)).grids)).toEqual(["g1", "g1.top", "g1.left"]);
  await designer.expectMarks(["text|g1.top/f:3;1"]);
});

test("a clue hides with its line and comes back with it, and the status bar says so", async ({ designer, page }, info) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.addStyleTag({ content: ".status { font-size: 0.8625rem } .toolset li span { font-size: 115% }" });
  await start(designer);
  await designer.drag([await tab(designer)]);
  await page.keyboard.press("t");
  await designer.drag([[3.5, -0.62]]);
  await page.keyboard.type("7");
  await designer.tool("Grid").click();
  const right = await off(designer, [4, 2], [1, 0], 11);
  await designer.drag([right, [right[0] - 1, 2]]);
  await expect(designer.message()).toHaveText("1 clue hidden. It comes back when its line has room again");
  // The hints of the tool give way to it, and to where the pointer is.
  const bar = (await page.getByRole("contentinfo").boundingBox())!;
  await page.screenshot({ path: info.outputPath("hidden-clue.png") });
  expect(await designer.message().evaluate((element) => element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight)).toBe(true);
  const where = (await page.locator("#where").boundingBox())!;
  expect(where.x + where.width).toBeLessThanOrEqual(bar.x + bar.width);
  expect(await designer.where().evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  for (const name of ["Given digit", "Answer digit"]) {
    const label = page.getByRole("navigation", { name: "Toolset" }).getByText(name, { exact: true });
    await expect(label).toBeVisible();
    expect(await label.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  await designer.expectMarks([]);
  const pushed = await off(designer, [3, 2], [1, 0], 11);
  await designer.drag([pushed, [pushed[0] + 1, 2]]);
  await designer.expectMarks(["text|g1.top/f:3;0"]);
});

for (const hidden of ["border|g1.top/e:3;0,H", `border|${halfName("g1.top/e:3;0,H", 1)}`, "fill|g1.top/f:3;0"]) {
  test(`Select all moves and copies just the visible digit while ${hidden} is hidden`, async ({ designer, page }) => {
    const errors: Error[] = [];
    page.on("pageerror", (error) => errors.push(error));
    const design = newDesign({ kind: "square", columns: 4, rows: 4 }, undefined, { sides: [{ axis: "y", end: "start" }], slots: 1 });
    design.start.set("text|g1/f:0,0", text("5"));
    design.start.set(hidden, hidden.startsWith("fill|") ? fill("#ffcc44") : { look: { ink: "auto", width: 0.1, dash: "solid" } });
    await designer.load(writeDesign(design));
    await designer.expectMarks(["text|g1/f:0,0", hidden]);
    await page.keyboard.press("g");
    const right = await off(designer, [4, 2], [1, 0], 11);
    await designer.drag([right, [right[0] - 1, 2]]);
    await designer.expectMarks(["text|g1/f:0,0"]);
    await page.keyboard.press("v");
    await page.keyboard.press("Control+a");
    await page.keyboard.press("ArrowRight");
    await designer.expectMarks(["text|g1/f:1,0"]);
    await page.keyboard.press("Control+d");
    await designer.expectMarks(["text|g1/f:1,0", "text|g1/f:2,0"]);
    expect(Object.keys((await saved(designer)).start)).toContain(hidden);
    await page.keyboard.press("g");
    const pushed = await off(designer, [3, 2], [1, 0], 11);
    await designer.drag([pushed, [pushed[0] + 1, 2]]);
    await designer.expectMarks(["text|g1/f:1,0", "text|g1/f:2,0", hidden]);
    expect(errors).toEqual([]);
  });
}

/** The texts in the clue block above the grid, by line and slot. */
const clues = async (designer: Designer) =>
  Object.fromEntries(Object.entries((await saved(designer)).start).map(([key, { text }]) => [key.replace("text|g1.top/f:", ""), text]));

test("clues are typed one after the other, end against the grid, and the block gets deeper for them", async ({ designer, page }) => {
  await start(designer);
  await designer.drag([await tab(designer)]);
  await page.getByRole("combobox", { name: "Toolset" }).selectOption("Picture clues");
  await page.keyboard.press("2");
  // A click lands on the slot that it is on, also just beyond the block.
  await designer.drag([[0.5, -1.5]]);
  await expect(designer.where()).toHaveText("column 1 · clue 2 from the grid · no text");
  await designer.drag([[0.5, -0.5]]);
  await expect(designer.where()).toHaveText("column 1 · clue 1 from the grid · no text");
  await expect(page.getByRole("contentinfo")).toContainText("Space the next clue Enter the next line Esc end the typing", { useInnerText: true });
  await page.keyboard.type("3 12");
  await page.keyboard.press("Enter");
  await page.keyboard.type("2");
  // Another colour for the next clue, which gets a slot of its own. A number is text here, and takes up no tool.
  const colours = page.getByRole("complementary", { name: "Settings" }).getByRole("group", { name: "Colour" });
  await colours.getByRole("button", { name: "Red" }).click();
  await page.keyboard.type("4");
  await colours.getByRole("button", { name: "Teal" }).click();
  await page.keyboard.press("Space");
  await expect(designer.where()).toHaveText("column 2 · clue 1 from the grid · no text");
  await page.keyboard.press("Escape");
  expect(await clues(designer)).toEqual({ "0;1": "3", "0;0": "12", "1;1": "2", "1;0": "4" });
  const { start: marks, grids, looks } = await saved(designer);
  expect(["1;1", "1;0"].map((slot) => looks[marks[`text|g1.top/f:${slot}`]!.look]!.backingPaint)).toEqual(["#22335c", "#c8452f"]);
  expect(grids["g1.top"]!.depth).toBe(2);
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  expect(await clues(designer)).toEqual({ "0;0": "3" });
  expect((await saved(designer)).grids["g1.top"]!.depth).toBe(1);
});

test("a stack is typed from three slots out, the next line begins as far out, and the panel closes the gaps", async ({ designer, page }) => {
  await start(designer);
  const [x, y] = await tab(designer);
  await designer.drag([[x, y], [x, y - 2]]);
  await page.getByRole("combobox", { name: "Toolset" }).selectOption("Picture clues");
  await page.keyboard.press("2");
  await designer.drag([[0.5, -2.5]]);
  await page.keyboard.type("3 1 2");
  await page.keyboard.press("Enter");
  await expect(designer.where()).toHaveText("column 2 · clue 3 from the grid · no text");
  await page.keyboard.type("4");
  // Plain Text does not go on by itself. A click puts the next clue where it is wanted.
  await page.keyboard.press("Escape");
  await page.keyboard.press("t");
  await page.getByLabel("Continue in the next place").uncheck();
  await designer.drag([[2.5, -1.5]]);
  await page.keyboard.type("5");
  await designer.drag([[2.5, -0.5]]);
  await page.keyboard.type("6");
  await page.keyboard.press("Enter");
  const typed = { "0;2": "3", "0;1": "1", "0;0": "2", "2;1": "5", "2;0": "6" };
  expect(await clues(designer)).toEqual({ ...typed, "1;2": "4" });
  await designer.tool("Grid").click();
  const close = designer.button("Close the gaps");
  await close.click();
  await expect(designer.message()).toHaveText("Gaps closed");
  expect(await clues(designer)).toEqual({ ...typed, "1;0": "4" });
  await close.click();
  await expect(designer.message()).toHaveText("There are no gaps between these clues");
});

test("a wrong number key loses nothing: the caret comes back behind its clue, and Fill paints clues over", async ({ designer, page }) => {
  await start(designer);
  const [x, y] = await tab(designer);
  await designer.drag([[x, y], [x, y - 1]]);
  await page.getByRole("combobox", { name: "Toolset" }).selectOption("Picture clues");
  const keys = page.getByRole("navigation", { name: "Toolset" }).locator("kbd");
  const paint = async (slot: string) => {
    const { start: marks, looks } = await saved(designer);
    return looks[marks[`text|g1.top/f:${slot}`]!.look]!.backingPaint;
  };
  await page.keyboard.press("2");
  await expect(keys.first()).toHaveText("1");
  await designer.drag([[0.5, -1.5]]);
  await expect(keys.first()).toHaveText("Alt 1");
  await page.keyboard.type("3");
  // Alt and 1 is a cell and no clue. Alt and the right number goes on behind the 3.
  await page.keyboard.press("Alt+1");
  await expect(designer.tool("Fill")).toHaveAttribute("aria-pressed", "true");
  await expect(keys.first()).toHaveText("1");
  await page.keyboard.press("2");
  await expect(keys.first()).toHaveText("Alt 1");
  // So it does once the pipette is put away.
  await page.getByRole("button", { name: "Pipette" }).first().click();
  await expect(keys.first()).toHaveText("1");
  await page.keyboard.press("Escape");
  await page.keyboard.type("4");
  expect(await clues(designer)).toEqual({ "0;1": "3", "0;0": "4" });
  // After a stroke of another tool, or Esc, the caret is gone for good.
  await page.keyboard.press("Alt+1");
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("2");
  await expect(keys.first()).toHaveText("1");
  await designer.drag([[1.5, -0.5]]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("1");
  await page.keyboard.press("2");
  await expect(keys.first()).toHaveText("1");

  // Fill gives both clues another colour with one drag, and takes it off again.
  await page.keyboard.press("f");
  await page.getByRole("button", { name: "Red", exact: true }).click();
  await designer.drag([[0.5, -0.5], [0.5, -1.5]]);
  expect([await paint("0;0"), await paint("0;1")]).toEqual(["#c8452f", "#c8452f"]);
  await designer.move([0.5, -1.5]);
  await expect(designer.where()).toHaveText("column 1 · clue 2 from the grid · red with “3”");
  await designer.drag([[0.5, -1.5]]);
  expect([await paint("0;0"), await paint("0;1")]).toEqual(["#c8452f", undefined]);
  expect((await clues(designer))["0;1"]).toBe("3");
});

test("Space leaves a clue without a number, and Alt and R turn the two colours of the clue being typed", async ({ designer, page }) => {
  await start(designer);
  await designer.drag([await tab(designer)]);
  await page.getByRole("combobox", { name: "Toolset" }).selectOption("Picture clues");
  await page.keyboard.press("2");
  await designer.drag([[0.5, -0.5]]);
  // A clue of one cell, then a 3, and nothing is left behind where the caret waits for the next line.
  await page.keyboard.type(" 3");
  await page.keyboard.press("Enter");
  await page.getByRole("radio", { name: "Split" }).check();
  // Option+R on a Mac gives ®. Turn by position, then turn back with the ordinary shortcut below.
  await page.evaluate(() => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "®", code: "KeyR", altKey: true, bubbles: true })));
  await page.keyboard.press("Space");
  await page.keyboard.press("Alt+Shift+r");
  await page.keyboard.type("2");
  await page.keyboard.press("Escape");
  expect(await clues(designer)).toEqual({ "0;1": "", "0;0": "3", "1;1": "", "1;0": "2" });
  const { start: marks } = await saved(designer);
  expect(["1;1", "1;0"].map((slot) => marks[`text|g1.top/f:${slot}`]!.from)).toEqual([2, undefined]);
  await designer.move([0.5, -1.5]);
  await expect(designer.where()).toHaveText("column 1 · clue 2 from the grid · navy without a number");
});

test("a list of clues is pasted at once, and a double click on a clue beside an open slot edits it", async ({ designer, page }) => {
  await start(designer);
  await designer.drag([await tab(designer)]);
  await page.keyboard.press("t");
  await page.getByLabel("Continue in the next place").check();
  await designer.drag([[0.5, -0.6]]);
  await page.evaluate(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "1 3\n\n2\n4 5 6\n");
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  expect(await clues(designer)).toEqual({ "0;1": "1", "0;0": "3", "2;0": "2", "3;2": "4", "3;1": "5", "3;0": "6" });
  await designer.drag([[2.5, -0.6]]);
  await page.keyboard.press("Space");
  await page.mouse.dblclick(...(await designer.at([2.5, -1.6])));
  await page.keyboard.type("0");
  await page.keyboard.press("Escape");
  expect((await clues(designer))["2;0"]).toBe("20");
});

test("says when a line has no room for another clue, and when deeper clues hide those of another line", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 5, Rows: 5 });
  await page.keyboard.press("g");
  const panel = page.getByRole("complementary", { name: "Settings" });
  // Row 1 starts at column 4 and has room for one clue: the next one would lie on the clue of column 1.
  await designer.drag([[0.5, 0.5], [2.5, 0.5], [2.5, 2.5], [1.5, 2.5], [1.5, 1.5]]);
  for (const name of ["Columns, top", "Rows, left"]) await panel.getByRole("button", { name: `Add clues: ${name}` }).click();
  await page.keyboard.press("t");
  await page.getByLabel("Continue in the next place").check();
  await designer.drag([[2.4, 0.5]]);
  await page.keyboard.type("1 2");
  await expect(designer.message()).toHaveText("There is no room for another clue on this line");
  await page.keyboard.press("Escape");
  // The clues of columns 2 and 3 stand below it, and get in its way with a second slot.
  await designer.drag([[3.5, -0.6]]);
  await page.keyboard.type("1 2");
  await expect(designer.message()).toHaveText("1 clue hidden. It comes back when its line has room again");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  expect(await clues(designer)).toEqual({ "3;0": "1", "text|g1.left/f:0;0": "1" });
  expect((await saved(designer)).grids["g1.top"]!.depth).toBe(1);
});

test("a switch that was just clicked leaves the letters and Undo to the tools", async ({ designer, page }) => {
  await start(designer);
  await designer.drag([await tab(designer)]);
  const room = page.getByRole("complementary", { name: "Settings" }).getByLabel("Clues make room");
  await expect(room).toBeChecked();
  await room.click();
  await page.keyboard.press("Control+z");
  await expect(room).toBeChecked();
  await expect(room).toBeFocused();
  await page.keyboard.press("Space");
  await expect(room).not.toBeChecked();
  await page.keyboard.press("t");
  await expect(designer.tool("Text")).toHaveAttribute("aria-pressed", "true");
});

test("a click of Grid on a clue block chooses it for the panel, also from the keyboard", async ({ designer, page }) => {
  await start(designer);
  await designer.drag([await tab(designer)]);
  const panel = page.getByRole("complementary", { name: "Settings" });
  await panel.getByRole("button", { name: "Add clues: Rows, left" }).click();
  const [top, left] = ["Columns, top 1 slot", "Rows, left 1 slot"].map((name) => panel.getByRole("button", { name }));
  await expect(left!).toHaveAttribute("aria-pressed", "true");
  const before = (await saved(designer)).grids;

  await designer.drag([[0.5, -0.6]]);
  await expect(top!).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("contentinfo")).toContainText("column 1 · clue 1 from the grid");
  await designer.move([-0.6, 0.5]);
  await designer.sheet.focus();
  await page.keyboard.press("Enter");
  await expect(left!).toHaveAttribute("aria-pressed", "true");
  expect((await saved(designer)).grids).toEqual(before);
});

test("at a step a border between two stacks is erased from either side", async ({ designer, page }) => {
  await start(designer);
  const [x, y] = await tab(designer);
  await designer.drag([[x, y], [x, y - 1]]);
  // Without its first cell the third column has its clues one cell lower.
  await designer.drag([[2.5, 0.5]]);
  await page.keyboard.press("b");
  const along = (beside: number): Point[] => [-1.12, -0.12].map((at) => [2 + beside, at]);
  await designer.drag(along(-0.1));
  await designer.expectMarks(["border|g1.top/e:2;1,L"]);
  await designer.drag(along(0.1));
  await designer.expectMarks([]);
});

test("Fit leaves room for the tabs while Grid is chosen", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 30, Rows: 30 });
  await page.keyboard.press("g");
  await designer.button("Fit").click();
  const tabs = designer.sheet.getByText("+ clues");
  await expect(tabs).toHaveCount(4);
  const window = (await designer.sheet.boundingBox())!;
  for (const tab of await tabs.all()) {
    const { x, y, width, height } = (await tab.boundingBox())!;
    expect([x > window.x, y > window.y, x + width < window.x + window.width, y + height < window.y + window.height]).toEqual([true, true, true, true]);
  }
  // Without it the grid takes as much of the window as it can.
  const { zoom } = await designer.view();
  await page.keyboard.press("f");
  await designer.button("Fit").click();
  expect((await designer.view()).zoom).toBeGreaterThan(zoom);
});

test("New can begin with clues, on triangles in three directions", async ({ designer, page }) => {
  await designer.button("New").click();
  const dialog = page.getByRole("dialog", { name: "New design" });
  await dialog.getByText("Triangles").click();
  await dialog.getByLabel("Rows, left").check();
  // Lines of another direction end at the same sides.
  await expect(dialog.getByLabel("\\ strips, upper left")).toBeDisabled();
  await dialog.getByLabel("/ strips, upper right").check();
  await dialog.getByLabel("\\ strips, lower right").check();
  await expect(dialog.getByLabel("Rows, right")).toBeDisabled();
  await dialog.getByLabel("Slots on a line").fill("2");
  await dialog.getByRole("button", { name: "Create" }).click();
  const { grids } = await saved(designer);
  expect(Object.entries(grids).map(([id, { depth }]) => [id, depth])).toEqual([["g1", undefined], ["g1.left", 2], ["g1.upper-right", 2], ["g1.lower-right", 2]]);
});
