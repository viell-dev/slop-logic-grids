import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  at,
  chooseTool,
  drag,
  newDesign,
  openDesigner,
  save,
  saveState,
  stage,
  waitForStableGrid,
  type Grid,
  type SavedDesign,
} from "./helpers";

const COLS = 6;
const ROWS = 4;
// Lowercase and mixed-case text, including characters whose case mapping differs from ASCII.
const EDGE = "aé ß";
const VERTEX = "ǅx ñÑ";
const FREE = "ωΣ q";

test.use({ viewport: { width: 1600, height: 1000 } });

async function setup(page: Page): Promise<Grid> {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  return waitForStableGrid(page, COLS, ROWS);
}

const keys = (record: Record<string, unknown>) => Object.keys(record).sort();

/** The border keys the canvas is drawing right now, read from the SVG rather than from a saved file. */
const liveBorders = (page: Page) =>
  stage(page)
    .locator("[data-layer='border']")
    .evaluateAll((lines) => lines.map((line) => line.getAttribute("data-key") ?? "").sort());

const labelText = (page: Page, text: string): Locator =>
  stage(page).locator("[data-layer='label'] text").filter({ hasText: text });

/** Places a label with the Text tool, optionally as a free (Alt) position, by real clicks and typing. */
async function placeLabel(page: Page, grid: Grid, x: number, y: number, text: string, free = false): Promise<void> {
  const point = at(grid, x, y);
  await page.mouse.move(point.x, point.y);
  if (free) await page.keyboard.down("Alt");
  await page.mouse.click(point.x, point.y);
  if (free) await page.keyboard.up("Alt");
  await expect(page.getByTestId("label-editor")).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(labelText(page, text)).toBeVisible();
}

test("a vertical border from the top-left vertex has no spur and shows live while dragging and reversing", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Border");

  // Press exactly on the corner vertex and wobble slightly right before heading down the left edge, as a hand does.
  const start = at(grid, 0, 0);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(...xy(at(grid, 0.18, 0.12)), { steps: 4 });
  await page.mouse.move(...xy(at(grid, 0.06, 3)), { steps: 16 });

  // Before release the SVG already draws the whole edge, and no horizontal segment.
  await expect.poll(() => liveBorders(page)).toEqual(["v,0,0", "v,0,1", "v,0,2"]);

  // Reversing takes the far segment back, still before release.
  await page.mouse.move(...xy(at(grid, 0.04, 2)), { steps: 8 });
  await expect.poll(() => liveBorders(page)).toEqual(["v,0,0", "v,0,1"]);
  await page.mouse.move(...xy(at(grid, 0.04, 3)), { steps: 8 });
  await expect.poll(() => liveBorders(page)).toEqual(["v,0,0", "v,0,1", "v,0,2"]);
  await page.mouse.up();

  const saved = await save(page, info.outputPath("border.json"));
  expect(keys(saved.design.start.borders)).toEqual(["v,0,0", "v,0,1", "v,0,2"]);
});

test("fill and lowercase Unicode labels on an edge, a vertex and a free point keep case, scale with zoom, and move without touching the border", async ({ page }, info) => {
  let grid = await setup(page);

  await chooseTool(page, "Border");
  await drag(page, [at(grid, 0, 0), at(grid, 0, 3)]);
  await chooseTool(page, "Fill");
  await page.mouse.click(...xy(at(grid, 0.5, 1.5)));
  const painted = await save(page, info.outputPath("painted.json"));
  expect(keys(painted.design.start.borders)).toEqual(["v,0,0", "v,0,1", "v,0,2"]);
  expect(keys(painted.design.start.fills)).toEqual(["0,1"]);

  await chooseTool(page, "Text");
  await placeLabel(page, grid, 3, 1.5, EDGE);
  await placeLabel(page, grid, 0, 2, VERTEX);
  await placeLabel(page, grid, 4.3, 2.7, FREE, true);

  // The SVG renders exactly the typed text: no CSS case transform and no fixed CSS font size overriding the zoom.
  for (const text of [EDGE, VERTEX, FREE]) {
    const rendered = labelText(page, text);
    expect(await rendered.textContent()).toBe(text);
    const style = await rendered.evaluate((element) => {
      const computed = getComputedStyle(element);
      return { transform: computed.textTransform, caps: computed.fontVariantCaps };
    });
    expect(style).toEqual({ transform: "none", caps: "normal" });
  }

  const labelled = await save(page, info.outputPath("labelled.json"));
  const byText = (text: string) => labelled.design.start.labels.find((label) => label.text === text);
  expect(byText(EDGE)).toMatchObject({ x: 3, y: 1.5 });
  expect(byText(VERTEX)).toMatchObject({ x: 0, y: 2 });
  expect(byText(FREE)?.x).toBeCloseTo(4.3, 1);
  expect(byText(FREE)?.y).toBeCloseTo(2.7, 1);
  expect(labelled.design.start.borders).toEqual(painted.design.start.borders);
  expect(labelled.design.start.fills).toEqual(painted.design.start.fills);

  // Rendered text grows in proportion to the cells when zooming in.
  const heightOf = async (text: string) => (await labelText(page, text).boundingBox())!.height;
  const before = { cell: grid.cellH, text: await heightOf(EDGE) };
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  grid = await waitForStableGrid(page, COLS, ROWS);
  const cellRatio = grid.cellH / before.cell;
  expect(cellRatio).toBeGreaterThan(1.2);
  const textRatio = (await heightOf(EDGE)) / before.text;
  expect(Math.abs(textRatio / cellRatio - 1)).toBeLessThan(0.08);

  // Drag the vertex label sitting on the border off it with Select; the border stays drawn throughout.
  await chooseTool(page, "Select");
  const box = (await labelText(page, VERTEX).boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + grid.cellW * 2, from.y + grid.cellH, { steps: 12 });
  expect(await liveBorders(page)).toEqual(["v,0,0", "v,0,1", "v,0,2"]);
  await page.mouse.up();

  const moved = await save(page, info.outputPath("moved.json"));
  expect(moved.design.start.labels.find((label) => label.text === VERTEX)).toMatchObject({ x: 2, y: 3 });
  expect(moved.design.start.borders).toEqual(painted.design.start.borders);
  expect(moved.design.start.fills).toEqual(painted.design.start.fills);
  expect(await liveBorders(page)).toEqual(["v,0,0", "v,0,1", "v,0,2"]);
});

test("Select can retype a label in place, cancel it and undo just the text change", async ({ page }) => {
  const grid = await setup(page);
  await chooseTool(page, "Text");
  await placeLabel(page, grid, 2, 1.5, "龍");
  await chooseTool(page, "Select");
  const field = page.getByTestId("label-editor");
  await page.mouse.dblclick(...xy(at(grid, 2, 1.5)));
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("龍");
  await page.keyboard.type("bvf");
  await page.keyboard.press("Escape");
  await expect(labelText(page, "龍")).toBeVisible();
  await page.mouse.dblclick(...xy(at(grid, 2, 1.5)));
  await expect(field).toBeFocused();
  await page.keyboard.insertText("á→");
  await page.keyboard.press("Enter");
  await expect(labelText(page, "á→")).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(labelText(page, "龍")).toBeVisible();
  await expect(stage(page).locator("[data-layer='label']")).toHaveCount(1);
});

test("Ctrl+S while typing a label commits the text with its case and saves", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Text");
  await page.mouse.click(...xy(at(grid, 1.5, 0.5)));
  await expect(page.getByTestId("label-editor")).toBeFocused();
  await page.keyboard.type("mIxEd ǆ");
  await expect(saveState(page)).toHaveText("Unsaved changes");

  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 5_000 }),
    page.keyboard.press("Control+s"),
  ]);
  const path = info.outputPath("shortcut.json");
  await download.saveAs(path);
  const design = JSON.parse(await readFile(path, "utf8")) as SavedDesign;
  expect(design.start.labels).toEqual([expect.objectContaining({ text: "mIxEd ǆ", x: 1.5, y: 0.5 })]);
  await expect(labelText(page, "mIxEd ǆ")).toBeVisible();
});

function xy(point: { x: number; y: number }): [number, number] {
  return [point.x, point.y];
}
