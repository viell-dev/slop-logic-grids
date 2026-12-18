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
