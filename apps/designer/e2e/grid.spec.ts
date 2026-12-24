import { readFile } from "node:fs/promises";
import { expect, test, type Designer } from "./designer";

type Point = [number, number];

/** A grid of 4 × 4 squares with a navy cell, then Grid chosen by its key. Sheet points are in cells. */
async function start(designer: Designer) {
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await designer.page.keyboard.press("f");
  await designer.drag([[1.5, 1.5]]);
  await designer.page.keyboard.press("g");
  await expect(designer.tool("Grid")).toHaveAttribute("aria-pressed", "true");
}

/** The printed cells of the grid and the places of the marks, as the file has them. */
async function saved(designer: Designer): Promise<{ cells: number[][]; marks: string[] }> {
  const file = JSON.parse((await designer.save()).text) as { grids: { g1: { cells: number[][] } }; start: Record<string, unknown> };
  return { cells: file.grids.g1.cells, marks: Object.keys(file.start) };
}

/** Where the grip of a side shows: 11 pixels out from its middle, whatever the zoom. */
async function grip(designer: Designer, middle: Point, out: Point): Promise<Point> {
  const { zoom } = await designer.view();
  const off = 11 / (56 * zoom);
  return [middle[0] + out[0] * off, middle[1] + out[1] * off];
}

test("a click and a drag cut cells out, a drag from a cut cell brings them back, and the marks stay", async ({ designer, page }) => {
  await start(designer);
  await designer.drag([[1.5, 1.5]]);
  await designer.drag([[0.5, 2.5], [2.5, 2.5]]);
  expect(await saved(designer)).toEqual({ cells: [[0, 0, 3], [1, 0, 0], [1, 2, 3], [2, 3, 3], [3, 0, 3]], marks: ["fill|g1/f:1,1"] });
  // The first cell decides: from a cut cell the drag brings back what it passes, the printed cell beside it included.
  await designer.drag([[1.5, 1.5], [1.5, 2.5], [3.5, 2.5]]);
  expect((await saved(designer)).cells).toEqual([[0, 0, 3], [1, 0, 3], [2, 1, 3], [3, 0, 3]]);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  expect(await saved(designer)).toEqual({ cells: [[0, 0, 3], [1, 0, 3], [2, 0, 3], [3, 0, 3]], marks: ["fill|g1/f:1,1"] });
});

test("grips pull a side out and push one in by whole lines, and the panel says the size", async ({ designer, page }) => {
  await start(designer);
  const panel = page.getByRole("complementary", { name: "Settings" });
  await expect(panel).toContainText("4 rows × 4 columns, 16 cells");
  // The right grip, pulled out by two cells. While the button is held, the count shows beside the pointer.
  const right = await grip(designer, [4, 2], [1, 0]);
  await designer.press(right);
  await designer.move([right[0] + 1, 2], [right[0] + 2, 2]);
  await expect(page.locator(".doing")).toHaveText("+2 columns");
  await page.mouse.up();
  await expect(panel).toContainText("4 rows × 6 columns, 24 cells");
  // The bottom grip, pushed in by one row. The navy cell is in no row that goes.
  const bottom = await grip(designer, [3, 4], [0, 1]);
  await designer.drag([bottom, [bottom[0], bottom[1] - 1]]);
  await expect(panel).toContainText("3 rows × 6 columns, 18 cells");
  expect(await saved(designer)).toEqual({ cells: [[0, 0, 5], [1, 0, 5], [2, 0, 5]], marks: ["fill|g1/f:1,1"] });
  await page.keyboard.press("Control+z");
  await expect(panel).toContainText("4 rows × 6 columns, 24 cells");
});

test("on triangles each of the six sides has a grip", async ({ designer, page }) => {
  await designer.create("Triangles", { "Cells along a side": 2 });
  await page.keyboard.press("g");
  const panel = page.getByRole("complementary", { name: "Settings" });
  await expect(panel).toContainText("4 rows × 4 \\ strips × 4 / strips, 24 cells");
  // The bottom side runs from 2 to 4 at four rows down. Pulled down by a row, it gains a row of three triangles.
  const height = Math.sqrt(3) / 2;
  const bottom = await grip(designer, [3, 4 * height], [0, 1]);
  await designer.drag([bottom, [bottom[0], bottom[1] + height]]);
  await expect(panel).toContainText("5 rows × 4 \\ strips × 4 / strips, 27 cells");
});

/** Where the grip between two lines shows: 24 pixels out along them from the frame, whatever the zoom. */
async function tick(designer: Designer, frame: Point, out: Point): Promise<Point> {
  const { zoom } = await designer.view();
  const off = 24 / (56 * zoom);
  return [frame[0] + out[0] * off, frame[1] + out[1] * off];
}

test("a grip between two lines opens a gap, the panel sizes it and closes it, and the marks stay", async ({ designer, page }) => {
  await start(designer);
  const panel = page.getByRole("complementary", { name: "Settings" });
  await expect(panel).toContainText("Drag a grip between two lines");
  // The grip above the line between the second and third column, dragged right by half a cell.
  const between = await tick(designer, [2, 0], [0, -1]);
  await designer.press(between);
  await designer.move([between[0] + 0.25, between[1]], [between[0] + 0.5, between[1]]);
  await expect(page.locator(".doing")).toHaveText("Gap 0.50 cell");
  await page.mouse.up();
  const size = panel.getByLabel("Gap between columns 2 and 3, in cells");
  await expect(size).toHaveValue("0.5");
  // Typed in the panel, one step to undo. A row gap opens from the panel too.
  await size.fill("1.25");
  await size.press("Enter");
  await panel.getByLabel("Lines of the new gap").selectOption({ label: "rows" });
  await panel.getByLabel("After line").fill("3");
  await panel.getByRole("button", { name: "Open" }).click();
  await expect(panel.getByLabel("Gap between rows 3 and 4, in cells")).toHaveValue("0.5");
  const file = JSON.parse((await designer.save()).text) as { grids: { g1: { gaps: unknown[] } }; start: Record<string, unknown> };
  expect(file.grids.g1.gaps).toEqual([{ axis: "x", before: 3, size: 0.5 }, { axis: "y", before: 2, size: 1.25 }]);
  expect(Object.keys(file.start)).toEqual(["fill|g1/f:1,1"]);
  // The cell after the gap is drawn where the gap puts it, and a click there cuts it.
  await designer.drag([[3.5, 0.5]]);
  expect((await saved(designer)).cells).toEqual([[0, 0, 1], [0, 3, 3], [1, 0, 3], [2, 0, 3], [3, 0, 3]]);
  await page.keyboard.press("Control+z");
  await panel.getByRole("button", { name: "Close the gap between columns 2 and 3" }).click();
  await expect(panel.getByLabel("Gap between columns 2 and 3, in cells")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(size).toHaveValue("1.25");
  // Before the row gap, and before the size was typed.
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(size).toHaveValue("0.5");
});

test("New takes its size from a drag over its picture, on squares and on triangles", async ({ designer, page }) => {
  await designer.button("New").click();
  const dialog = page.getByRole("dialog", { name: "New design" });
  // Nothing of the sheet shows through the window.
  await expect(dialog).toHaveCSS("background-color", "rgb(39, 44, 52)");
  const picture = dialog.locator(".picture svg");
  /** Where a point of the picture is in the window: in cells from its upper left corner, or from its middle. */
  const on = (point: Point, fromMiddle = false) =>
    picture.evaluate((svg: SVGSVGElement, [[x, y], middle]) => {
      const box = svg.viewBox.baseVal;
      const [left, top] = middle ? [box.x + box.width / 2, box.y + box.height / 2] : [0, 0];
      const p = new DOMPoint(left + x * 56, top + y * 56).matrixTransform(svg.getScreenCTM()!);
      return [p.x, p.y] as Point;
    }, [point, fromMiddle] as const);
  await page.mouse.move(...(await on([0.5, 0.5])));
  await page.mouse.down();
  await page.mouse.move(...(await on([3.5, 2.5])));
  await page.mouse.move(...(await on([6.5, 4.5])));
  await page.mouse.up();
  await expect(dialog.getByLabel("Columns", { exact: true })).toHaveValue("7");
  await expect(dialog.getByLabel("Rows", { exact: true })).toHaveValue("5");
  // On triangles the drag measures from the middle: two and a half cells out is a side of three.
  await dialog.getByText("Triangles").click();
  await page.mouse.move(...(await on([0, 0], true)));
  await page.mouse.down();
  await page.mouse.move(...(await on([2.5, 0], true)));
  await page.mouse.up();
  await expect(dialog.getByLabel("Cells along a side")).toHaveValue("3");
  await dialog.getByText("Squares").click();
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("complementary", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("g");
  await expect(page.getByRole("complementary", { name: "Settings" })).toContainText("5 rows × 7 columns, 35 cells");
});

test("New asks for the look and shows it, and Add grid takes that of the grid beside it", async ({ designer, page }) => {
  await designer.button("New").click();
  const dialog = page.getByRole("dialog", { name: "New design" });
  await expect(dialog.getByRole("radio", { name: "Dots" })).toBeChecked();
  const lines = dialog.locator('.picture [stroke="#a7adb8"]');
  await expect(lines).toHaveCount(0);
  await dialog.getByText("Ruled").click();
  await expect(lines.first()).toBeAttached();
  await dialog.getByRole("button", { name: "Create" }).click();
  await page.keyboard.press("g");
  await expect(page.getByRole("complementary", { name: "Settings" }).getByRole("button", { name: "Ruled" })).toHaveAttribute("aria-pressed", "true");
  await designer.button("Add grid").click();
  const another = page.getByRole("dialog", { name: "Add grid" });
  await expect(another.getByText("Look")).toHaveCount(0);
  await expect(another.locator('.picture [stroke="#a7adb8"]').first()).toBeAttached();
  await another.getByRole("button", { name: "Add" }).click();
  const { grids } = JSON.parse((await designer.save()).text) as { grids: Record<string, { look: unknown }> };
  expect(grids.g1!.look).toEqual({ dots: false, lines: "solid", frame: "heavy" });
  expect(grids.g2!.look).toEqual(grids.g1!.look);
});

test("a preset sets the parts of the look, a part changes on its own, and each is one step without moving a mark", async ({ designer, page }) => {
  await start(designer);
  const panel = page.getByRole("complementary", { name: "Settings" });
  const look = async () => (JSON.parse((await designer.save()).text) as { grids: { g1: { look: unknown } } }).grids.g1.look;
  await expect(panel.getByRole("button", { name: "Dots" })).toHaveAttribute("aria-pressed", "true");
  await panel.getByRole("button", { name: "Ruled" }).click();
  expect(await look()).toEqual({ dots: false, lines: "solid", frame: "heavy" });
  await panel.getByLabel(/Heavier every/).fill("2");
  await panel.getByLabel(/Heavier every/).press("Enter");
  await panel.getByRole("button", { name: "Paper" }).click();
  // Heavier lines stay with another preset, which is still that preset.
  expect(await look()).toEqual({ dots: false, lines: "dotted", heavyEvery: 2, frame: "heavy", paper: "#f4efe3" });
  await expect(panel.getByRole("button", { name: "Paper" })).toHaveAttribute("aria-pressed", "true");
  await panel.getByText("Corners").click();
  await panel.getByRole("group", { name: "Paper" }).getByRole("button", { name: "None" }).click();
  expect(await look()).toEqual({ dots: false, lines: "dotted", heavyEvery: 2, frame: "corners" });
  await expect(panel.getByRole("button", { name: "Paper" })).toHaveAttribute("aria-pressed", "false");
  expect((await saved(designer)).marks).toEqual(["fill|g1/f:1,1"]);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  expect(await look()).toEqual({ dots: false, lines: "solid", frame: "heavy" });
});

test("Paper gives the clue blocks of the grid trays, and their lines, frame and paper change for that grid alone", async ({ designer, page }) => {
  await designer.load(await readFile(new URL("../examples/gaps-and-clues.json", import.meta.url), "utf8"), "gaps-and-clues.json");
  await page.keyboard.press("g");
  const panel = page.getByRole("complementary", { name: "Settings" });
  const looks = async () => {
    const { grids } = JSON.parse((await designer.save()).text) as { grids: Record<string, { kind: string; look: object }> };
    return Object.fromEntries(Object.entries(grids).filter(([, grid]) => grid.kind === "clues").map(([id, grid]) => [id, grid.look]));
  };
  const boxes = { lines: "solid", frame: "thin", paper: "#ffffff" };
  const others = { "g2.rows": boxes, "g2.up": boxes, "g2.down": boxes };
  // The file may still be opening.
  await expect.poll(looks).toEqual({ "g1.top": boxes, "g1.left": boxes, ...others });
  await panel.getByRole("button", { name: "Paper", exact: true }).click();
  const trays = { lines: "none", frame: "none", paper: "#e9e3d3" };
  expect(await looks()).toEqual({ "g1.top": trays, "g1.left": trays, ...others });
  await panel.getByRole("group", { name: "Lines between clues" }).getByText("Dotted").click();
  await panel.getByRole("group", { name: "Frame round clues" }).getByText("Heavy").click();
  await panel.getByRole("group", { name: "Paper under clues" }).getByRole("button", { name: "None" }).click();
  const own = { lines: "dotted", frame: "heavy" };
  expect(await looks()).toEqual({ "g1.top": own, "g1.left": own, ...others });
  await expect(panel.getByRole("button", { name: "Paper", exact: true })).toHaveAttribute("aria-pressed", "false");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  expect((await looks())["g1.top"]).toEqual(trays);
});
