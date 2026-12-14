import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  at,
  chooseTool,
  drag,
  measureGrid,
  newDesign,
  openDesigner,
  save,
  showSide,
  stage,
  waitForStableGrid,
  type Grid,
  type Point,
  type SavedDrawing,
} from "./helpers";

const COLS = 4;
const ROWS = 3;
/** Column clues stacked above the second column, the furthest well outside the default paper's margin. */
const STACK = [
  { x: 1.5, y: -0.5, text: "A1" },
  { x: 1.5, y: -1.5, text: "B22" },
  { x: 1.5, y: -2.5, text: "C333" },
];
/** A long row clue on the left, positioned beyond the default margin and reaching further left still. */
const ROW = { x: -2.5, y: 1.5, text: "Row clue 9 8 7 6 5" };
const CLUES = [...STACK, ROW];
const CHANGED = "Z0";

test.use({ viewport: { width: 1440, height: 900 } });

const canvas = (page: Page) => page.getByTestId("drawing-canvas");
const labelGroup = (page: Page, text: string): Locator =>
  stage(page).locator("[data-layer='label']").filter({ has: page.locator("text", { hasText: text }) });

/** Waits a frame so a re-render caused by the last key has reached layout before measuring. */
const nextFrame = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

async function expectInside(inner: Locator, outer: Locator, what: string): Promise<void> {
  const a = (await inner.boundingBox())!;
  const b = (await outer.boundingBox())!;
  expect(a.x, `${what} left`).toBeGreaterThanOrEqual(b.x - 1);
  expect(a.y, `${what} top`).toBeGreaterThanOrEqual(b.y - 1);
  expect(a.x + a.width, `${what} right`).toBeLessThanOrEqual(b.x + b.width + 1);
  expect(a.y + a.height, `${what} bottom`).toBeLessThanOrEqual(b.y + b.height + 1);
}

async function expectPointOnCanvas(page: Page, point: Point): Promise<void> {
  const box = (await canvas(page).boundingBox())!;
  expect(point.x).toBeGreaterThan(box.x + 4);
  expect(point.y).toBeGreaterThan(box.y + 4);
  expect(point.x).toBeLessThan(box.x + box.width - 4);
  expect(point.y).toBeLessThan(box.y + box.height - 4);
}

/** Clicks with the Text tool and types one key at a time, checking the grid holds still throughout. */
async function placeClue(page: Page, grid: Grid, clue: { x: number; y: number; text: string }): Promise<void> {
  const point = at(grid, clue.x, clue.y);
  await expectPointOnCanvas(page, point);
  await page.mouse.click(point.x, point.y);
  await expect(page.getByTestId("label-editor")).toBeFocused();
  for (const key of clue.text) {
    await page.keyboard.type(key);
    await nextFrame(page);
    expect(await measureGrid(page, COLS, ROWS), `grid moved while typing "${clue.text}"`).toEqual(grid);
  }
  await page.keyboard.press("Enter");
  await expect(labelGroup(page, clue.text)).toBeVisible();
  await nextFrame(page);
  expect(await measureGrid(page, COLS, ROWS), `grid moved committing "${clue.text}"`).toEqual(grid);
}

/** Each label's hit box is centred on its position, so its centre shows where the label sits on screen. */
async function expectLabelsAt(page: Page, grid: Grid, clues: { x: number; y: number; text: string }[]): Promise<void> {
  for (const clue of clues) {
    const box = (await labelGroup(page, clue.text).locator("rect.hit").boundingBox())!;
    const want = at(grid, clue.x, clue.y);
    expect(Math.abs(box.x + box.width / 2 - want.x), `${clue.text} x on screen`).toBeLessThan(1.5);
    expect(Math.abs(box.y + box.height / 2 - want.y), `${clue.text} y on screen`).toBeLessThan(1.5);
  }
}

const positions = (drawing: SavedDrawing | null | undefined) =>
  (drawing?.labels ?? []).map(({ x, y, text }) => ({ x, y, text })).sort((a, b) => a.text.localeCompare(b.text));
const sorted = (clues: { x: number; y: number; text: string }[]) =>
  [...clues].sort((a, b) => a.text.localeCompare(b.text));

test("stacked and long clues outside the default paper keep exact positions through Fit, Copy to End and side switches", async ({ page }, info) => {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);

  // Zoom out from the fit and pan down-right to leave room above and to the left of the grid.
  await page.getByRole("button", { name: "Zoom out" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
  let grid = await waitForStableGrid(page, COLS, ROWS);
  await chooseTool(page, "Hand");
  const middle = at(grid, COLS / 2, ROWS / 2);
  await drag(page, [middle, { x: middle.x + grid.cellW, y: middle.y + grid.cellH }]);
  grid = await waitForStableGrid(page, COLS, ROWS);

  await chooseTool(page, "Text");
  const zoom = page.locator("output[aria-label='Zoom level']");
  const initialZoom = await zoom.innerText();
  for (const clue of CLUES) await placeClue(page, grid, clue);
  await expect(zoom).toHaveText(initialZoom);
  await expectLabelsAt(page, grid, CLUES);

  const placed = await save(page, info.outputPath("placed.json"));
  expect(positions(placed.design.start)).toEqual(sorted(CLUES));

  // Fit takes in every clue, long text included, on the paper and inside the drawing area.
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  grid = await waitForStableGrid(page, COLS, ROWS);
  for (const clue of CLUES) {
    const text = labelGroup(page, clue.text).locator("text");
    await expectInside(text, stage(page).getByTestId("paper"), `${clue.text} on the paper`);
    await expectInside(text, canvas(page), `${clue.text} in the drawing area`);
  }
  await expectLabelsAt(page, grid, CLUES);

  // Copy to End, then zoom and pan there before switching back.
  await page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Copy Start to End" }).click();
  await expect(stage(page)).toHaveAccessibleName("End drawing");
  await page.getByRole("button", { name: "Zoom in" }).click();
  grid = await waitForStableGrid(page, COLS, ROWS);
  await chooseTool(page, "Hand");
  const centre = at(grid, COLS / 2, ROWS / 2);
  await drag(page, [centre, { x: centre.x + grid.cellW / 2, y: centre.y + grid.cellH / 2 }]);
  grid = await waitForStableGrid(page, COLS, ROWS);
  await expectLabelsAt(page, grid, CLUES);

  await showSide(page, "Start");
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(grid);
  await expectLabelsAt(page, grid, CLUES);

  // Retype the top clue on Start in place.
  await chooseTool(page, "Select");
  const top = STACK[2]!;
  const point = at(grid, top.x, top.y);
  await expectPointOnCanvas(page, point);
  await page.mouse.dblclick(point.x, point.y);
  const field = page.getByTestId("label-editor");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(top.text);
  await page.keyboard.press("Control+A");
  await page.keyboard.type(CHANGED);
  await page.keyboard.press("Enter");
  await expect(labelGroup(page, CHANGED)).toBeVisible();
  await expect(labelGroup(page, top.text)).toHaveCount(0);
  const changed = CLUES.map((clue) => (clue === top ? { ...clue, text: CHANGED } : clue));
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(grid);
  await expectLabelsAt(page, grid, changed);

  // End still shows the copy, at the same place on screen.
  await showSide(page, "End");
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(grid);
  await expect(labelGroup(page, CHANGED)).toHaveCount(0);
  await expectLabelsAt(page, grid, CLUES);
  await showSide(page, "Start");
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(grid);
  await expectLabelsAt(page, grid, changed);

  const final = await save(page, info.outputPath("final.json"));
  expect(positions(final.design.start)).toEqual(sorted(changed));
  expect(positions(final.design.end)).toEqual(sorted(CLUES));
  expect(final.design.end?.labels).toEqual(placed.design.start.labels);
});

test("Fit includes the outline of an outside clue that overlaps the grid", async ({ page }) => {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  const grid = await waitForStableGrid(page, COLS, ROWS);
  // Keep the anchor close enough that even a narrow system font crosses the perimeter.
  await placeClue(page, grid, { x: -1, y: 1.5, text: ROW.text });
  const text = labelGroup(page, ROW.text).locator("text");
  await expect(text).toHaveAttribute("stroke", /^#[0-9a-f]{6}$/i);
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await expectInside(text, stage(page).getByTestId("paper"), "row clue on paper");
  await expectInside(text, canvas(page), "row clue on canvas");
});
