import { expect, test, type Page } from "@playwright/test";
import { at, chooseTool, drag, newDesign, openDesigner, save, stage, waitForStableGrid, type Grid } from "./helpers";

const COLS = 7;
const ROWS = 5;

test.use({ viewport: { width: 1600, height: 1000 } });

async function setup(page: Page): Promise<Grid> {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  return waitForStableGrid(page, COLS, ROWS);
}

const keys = (record: Record<string, unknown>) => Object.keys(record).sort();

test("a fill drag marks the cells it crosses, retracing takes some back, and undo/redo treat it as one step", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Fill");

  // Fill an existing cell first, so the drag passes over a fill.
  const first = at(grid, 2.5, 1.5);
  await page.mouse.click(first.x, first.y);
  const before = await save(page, info.outputPath("before.json"));
  expect(keys(before.design.start.fills)).toEqual(["2,1"]);
  const fillColor = before.design.start.fills["2,1"];

  // Change colour, then drag right across five cells over the filled one, back two cells, and release.
  await page.getByRole("radiogroup", { name: "Colour" }).getByRole("radio", { name: "#FBE3B9" }).click();
  await drag(page, [at(grid, 0.5, 1.5), at(grid, 4.5, 1.5), at(grid, 2.5, 1.5)]);
  const after = await save(page, info.outputPath("after.json"));
  expect(keys(after.design.start.fills)).toEqual(["0,1", "1,1", "2,1"]);
  expect(after.design.start.fills["2,1"]).toBe("#fbe3b9");

  // One undo restores exactly the state before the drag, including the earlier fill's colour.
  await page.getByRole("button", { name: "Undo" }).click();
  const undone = await save(page, info.outputPath("undone.json"));
  expect(undone.design.start.fills).toEqual({ "2,1": fillColor });

  await page.getByRole("button", { name: "Redo" }).click();
  const redone = await save(page, info.outputPath("redone.json"));
  expect(redone.design.start).toEqual(after.design.start);

  // Keyboard history works on the canvas too.
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+Shift+z");
  expect((await save(page, info.outputPath("keys.json"))).design.start).toEqual(after.design.start);
});

test("a border drag follows grid lines round a corner, partial reversal shortens it, and it undoes as one step", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Border");

  // From lattice point (1,1) right to (4,1), down to (4,3), then back up to (4,2).
  await drag(page, [at(grid, 1.1, 1), at(grid, 4, 1), at(grid, 4, 3), at(grid, 4, 2)]);
  const drawn = await save(page, info.outputPath("drawn.json"));
  expect(keys(drawn.design.start.borders)).toEqual(["h,1,1", "h,2,1", "h,3,1", "v,4,1"]);

  // Undo removes the whole stroke; redo brings it back unchanged.
  await page.getByRole("button", { name: "Undo" }).click();
  expect(keys((await save(page, info.outputPath("undone.json"))).design.start.borders)).toEqual([]);
  await page.getByRole("button", { name: "Redo" }).click();
  expect((await save(page, info.outputPath("redone.json"))).design.start).toEqual(drawn.design.start);

  // The perimeter is drawable from just outside the grid, round the top-left corner.
  await drag(page, [at(grid, 1.9, -0.2), at(grid, -0.2, -0.2), at(grid, -0.2, 2)]);
  const perimeter = await save(page, info.outputPath("perimeter.json"));
  expect(keys(perimeter.design.start.borders)).toEqual(
    ["h,0,0", "h,1,0", "h,1,1", "h,2,1", "h,3,1", "v,0,0", "v,0,1", "v,4,1"].sort(),
  );

  // Alt-drag erases along a line and is also one step.
  await drag(page, [at(grid, 1.1, 1), at(grid, 4, 1)], { alt: true });
  const erased = await save(page, info.outputPath("erased.json"));
  expect(keys(erased.design.start.borders)).toEqual(["h,0,0", "h,1,0", "v,0,0", "v,0,1", "v,4,1"].sort());
  await page.getByRole("button", { name: "Undo" }).click();
  expect((await save(page, info.outputPath("restored.json"))).design.start).toEqual(perimeter.design.start);
});

test("Escape during a drag cancels it without an undo step", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Fill");
  const from = at(grid, 0.5, 0.5);
  const to = at(grid, 3.5, 0.5);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  expect((await save(page, info.outputPath("cancelled.json"))).design.start.fills).toEqual({});
});

test("zoom and pan keep strokes on the cell under the pointer", async ({ page }, info) => {
  await setup(page);
  const zoom = page.locator("output[aria-label='Zoom level']");
  const initial = await zoom.textContent();

  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(zoom).not.toHaveText(initial ?? "");
  let grid = await waitForStableGrid(page, COLS, ROWS);

  // Pan right and down with the Hand tool by an amount that is not a whole number of cells.
  await chooseTool(page, "Hand");
  const handFrom = at(grid, 3.5, 2.5);
  await drag(page, [handFrom, { x: handFrom.x + grid.cellW * 1.37, y: handFrom.y + grid.cellH * 0.61 }]);
  const panned = await waitForStableGrid(page, COLS, ROWS);
  expect(Math.abs(panned.left - grid.left)).toBeGreaterThan(grid.cellW);
  grid = panned;

  // Precise clicks close to cell edges still pick the intended cells.
  await chooseTool(page, "Fill");
  for (const [x, y] of [
    [1.08, 1.08],
    [2.92, 1.5],
    [3.5, 2.92],
  ] as const) {
    const point = at(grid, x, y);
    await page.mouse.click(point.x, point.y);
  }
  expect(keys((await save(page, info.outputPath("zoomed.json"))).design.start.fills)).toEqual(["1,1", "2,1", "3,2"]);

  // Ctrl + wheel zooms, and Fit brings the whole grid back into view.
  const centre = at(grid, 3.5, 2.5);
  await page.mouse.move(centre.x, centre.y);
  const beforeWheel = await zoom.textContent();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -300);
  await page.keyboard.up("Control");
  await expect(zoom).not.toHaveText(beforeWheel ?? "");

  await page.getByRole("button", { name: "Fit" }).click();
  const fitted = await waitForStableGrid(page, COLS, ROWS);
  const box = (await stage(page).boundingBox())!;
  expect(fitted.left).toBeGreaterThanOrEqual(box.x);
  expect(fitted.top).toBeGreaterThanOrEqual(box.y);
  expect(fitted.left + fitted.cellW * COLS).toBeLessThanOrEqual(box.x + box.width + 0.5);
  expect(fitted.top + fitted.cellH * ROWS).toBeLessThanOrEqual(box.y + box.height + 0.5);
});
