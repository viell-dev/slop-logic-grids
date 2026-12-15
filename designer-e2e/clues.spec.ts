import { expect, test, type Locator, type Page } from "@playwright/test";
import { GUTTER } from "../apps/designer/src/canvasView";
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
/** Column clues stacked above the second column, the furthest well outside the margin a plain Fit keeps. */
const STACK = [
  { x: 1.5, y: -0.5, text: "A1" },
  { x: 1.5, y: -1.5, text: "B22" },
  { x: 1.5, y: -2.5, text: "C333" },
];
/** A long row clue on the left, positioned beyond that margin and reaching further left still. */
const ROW = { x: -2.5, y: 1.5, text: "Row clue 9 8 7 6 5" };
const CLUES = [...STACK, ROW];
const CHANGED = "Z0";

test.use({ viewport: { width: 1440, height: 900 } });

const canvas = (page: Page) => page.getByTestId("drawing-canvas");
const zoomLevel = (page: Page) => page.locator("output[aria-label='Zoom level']");
const command = (page: Page, name: "Fit" | "Home") => page.getByRole("button", { name, exact: true });
const labelGroup = (page: Page, text: string): Locator =>
  stage(page).locator("[data-layer='label']").filter({ has: page.locator("text", { hasText: text }) });

/** Waits a frame so a re-render caused by the last key has reached layout before measuring. */
const nextFrame = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

/**
 * Checks that Fit left an element, a label's outline included, whole on the stage and clear of the gutter around it.
 * Text that Fit did not allow for would reach into the gutter well before the canvas cut it off.
 */
async function expectFitted(page: Page, inner: Locator, what: string): Promise<void> {
  const a = (await inner.boundingBox())!;
  const b = (await canvas(page).boundingBox())!;
  const edge = GUTTER - 1;
  expect(a.x, `${what} left`).toBeGreaterThanOrEqual(b.x + edge);
  expect(a.y, `${what} top`).toBeGreaterThanOrEqual(b.y + edge);
  expect(a.x + a.width, `${what} right`).toBeLessThanOrEqual(b.x + b.width - edge);
  expect(a.y + a.height, `${what} bottom`).toBeLessThanOrEqual(b.y + b.height - edge);
}

/** Checks that no part of an element shows on the stage. */
async function expectOffStage(page: Page, inner: Locator, what: string): Promise<void> {
  const a = (await inner.boundingBox())!;
  const b = (await canvas(page).boundingBox())!;
  const apart = a.x > b.x + b.width || a.y > b.y + b.height || a.x + a.width < b.x || a.y + a.height < b.y;
  expect(apart, `${what} off the stage`).toBe(true);
}

/** Drags with the Hand tool across almost the whole stage, down and to the right, as often as asked. */
async function panFar(page: Page, times: number): Promise<void> {
  await chooseTool(page, "Hand");
  const box = (await canvas(page).boundingBox())!;
  const from = { x: box.x + 20, y: box.y + 20 };
  const to = { x: box.x + box.width - 20, y: box.y + box.height - 20 };
  for (let i = 0; i < times; i++) await drag(page, [from, to]);
  await nextFrame(page);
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

test("stacked and long clues outside the grid keep exact positions through Fit, Copy to End and side switches", async ({ page }, info) => {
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
  const initialZoom = await zoomLevel(page).innerText();
  for (const clue of CLUES) await placeClue(page, grid, clue);
  await expect(zoomLevel(page)).toHaveText(initialZoom);
  await expectLabelsAt(page, grid, CLUES);

  const placed = await save(page, info.outputPath("placed.json"));
  expect(positions(placed.design.start)).toEqual(sorted(CLUES));

  // Fit takes in every clue, long text included.
  await command(page, "Fit").click();
  grid = await waitForStableGrid(page, COLS, ROWS);
  for (const clue of CLUES) {
    await expectFitted(page, labelGroup(page, clue.text).locator("text"), clue.text);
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
  await command(page, "Fit").click();
  await waitForStableGrid(page, COLS, ROWS);
  await expectFitted(page, text, "row clue");
});

test("the sheet pans freely past the grid, takes a label there, and Home and Fit bring the view back", async ({ page }) => {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  const home = await waitForStableGrid(page, COLS, ROWS);
  const homeZoom = await zoomLevel(page).innerText();
  const gridBox = stage(page).getByTestId("grid");
  const surface = canvas(page).locator("svg.surface");
  const sheet = "rgb(255, 254, 250)";
  await expect(surface).toHaveCSS("background-color", sheet);

  // Change the zoom too, so Home has both to restore.
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(zoomLevel(page)).not.toHaveText(homeZoom);
  await panFar(page, 3);
  const away = await waitForStableGrid(page, COLS, ROWS);
  await expectOffStage(page, gridBox, "grid");
  await expect(surface).toHaveCSS("background-color", sheet);

  // With the grid out of sight the sheet still takes a label where it is clicked.
  await chooseTool(page, "Text");
  const box = (await canvas(page).boundingBox())!;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.click(middle.x, middle.y);
  await expect(page.getByTestId("label-editor")).toBeFocused();
  await page.keyboard.type("Far note");
  await page.keyboard.press("Enter");
  const note = labelGroup(page, "Far note");
  await expect(note).toBeVisible();
  const placed = (await note.locator("rect.hit").boundingBox())!;
  // Labels snap to half cells, so one lands within a quarter cell of the click on each axis.
  expect(Math.abs(placed.x + placed.width / 2 - middle.x)).toBeLessThanOrEqual(away.cellW / 4 + 1.5);
  expect(Math.abs(placed.y + placed.height / 2 - middle.y)).toBeLessThanOrEqual(away.cellH / 4 + 1.5);
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(away);

  // Home frames the grid alone, as a new design does, however far away other marks are.
  await command(page, "Home").click();
  await expect(zoomLevel(page)).toHaveText(homeZoom);
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(home);
  await expectOffStage(page, note.locator("text"), "far note");

  // Fit frames the grid and the distant label together.
  await command(page, "Fit").click();
  const fitted = await waitForStableGrid(page, COLS, ROWS);
  expect(fitted.cellW).toBeLessThan(home.cellW);
  await expectFitted(page, gridBox, "grid");
  await expectFitted(page, note.locator("text"), "far note");

  await command(page, "Home").click();
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(home);
});

test("the Home key returns to the grid from the drawing and moves the caret in text fields", async ({ page }) => {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  const home = await waitForStableGrid(page, COLS, ROWS);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await panFar(page, 1);
  const away = await waitForStableGrid(page, COLS, ROWS);
  expect(away).not.toEqual(home);

  // In the title and in a label being typed, Home goes to the start of the text and leaves the view alone.
  const title = page.getByRole("textbox", { name: "Design title" });
  await title.fill("itle");
  await title.press("End");
  await title.press("Home");
  await page.keyboard.type("T");
  await expect(title).toHaveValue("Title");
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(away);

  await chooseTool(page, "Text");
  const box = (await canvas(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const field = page.getByTestId("label-editor");
  await expect(field).toBeFocused();
  await page.keyboard.type("lue");
  await page.keyboard.press("Home");
  await page.keyboard.type("C");
  await expect(field).toHaveValue("Clue");
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(away);

  // Accepting the label returns focus to the drawing, where Home brings the grid back.
  await page.keyboard.press("Enter");
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("Home");
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(home);
});
