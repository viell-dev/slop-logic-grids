import { expect, test, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  chooseTool,
  drag,
  freshPage,
  newDesign,
  notice,
  onCanvas,
  open,
  openDesigner,
  save,
  showSide,
  stage,
  zoomOutTo,
  type Point,
  type SavedDesign,
} from "./helpers";

const COLS = 4;
const ROWS = 3;
const VIEWPORT = { width: 1440, height: 900 };

test.use({ viewport: VIEWPORT });

// ---- The sheet as shown ----------------------------------------------------------------------------------------

/**
 * Where the sheet is on screen. Positions below are in cells as shown, from the top-left corner of cell 0,0, which
 * spacing never moves. With 1.5 cells of space after the second column, the third column starts at 3.5.
 */
type Sheet = { left: number; top: number; scale: number };

const canvas = (page: Page) => page.getByTestId("drawing-canvas");
const gridBox = async (page: Page) => (await stage(page).getByTestId("grid").boundingBox())!;

/** Reads the sheet's place once two readings in a row agree. */
async function measureSheet(page: Page): Promise<Sheet> {
  let sheet: Sheet = { left: 0, top: 0, scale: 0 };
  let previous = "";
  await expect
    .poll(async () => {
      const box = await gridBox(page);
      sheet = { left: box.x, top: box.y, scale: Number(await canvas(page).getAttribute("data-scale")) };
      const now = JSON.stringify(sheet);
      const stable = now === previous && sheet.scale > 0;
      previous = now;
      return stable;
    })
    .toBe(true);
  return sheet;
}

const spot = (sheet: Sheet, x: number, y: number): Point => ({
  x: sheet.left + x * sheet.scale,
  y: sheet.top + y * sheet.scale,
});

async function click(page: Page, sheet: Sheet, x: number, y: number): Promise<void> {
  const point = spot(sheet, x, y);
  await page.mouse.click(point.x, point.y);
}

const trace = (page: Page, sheet: Sheet, ...path: [x: number, y: number][]) =>
  drag(page, path.map(([x, y]) => spot(sheet, x, y)));

const layer = (page: Page, name: string): Locator => stage(page).locator(`[data-layer='${name}']`);
const mark = (page: Page, name: "fill" | "border", key: string): Locator =>
  stage(page).locator(`[data-layer='${name}'][data-key='${key}']`);
const labelGroup = (page: Page, text: string): Locator =>
  layer(page, "label").filter({ has: page.getByText(text, { exact: true }) });

/** What should be on screen, by the mark's key or text. Faces give their top-left corner, borders both ends. */
type Shown = {
  faces?: Record<string, [x: number, y: number]>;
  borders?: Record<string, [x1: number, y1: number, x2: number, y2: number]>;
  labels?: Record<string, [x: number, y: number]>;
};

/** Expects marks at these places, within pixel rounding, and every face at its full size less the general gap. */
async function expectShown(page: Page, sheet: Sheet, { faces = {}, borders = {}, labels = {} }: Shown, gap = 0): Promise<void> {
  const near = (actual: number, expected: number, what: string) =>
    expect(Math.abs(actual - expected), `${what}: ${actual} should be near ${expected}`).toBeLessThan(2.5);
  await expect(async () => {
    for (const [key, [x, y]] of Object.entries(faces)) {
      const box = (await mark(page, "fill", key).boundingBox({ timeout: 1_000 }))!;
      const corner = spot(sheet, x + gap / 2, y + gap / 2);
      near(box.x, corner.x, `fill ${key} left`);
      near(box.y, corner.y, `fill ${key} top`);
      near(box.width, (1 - gap) * sheet.scale, `fill ${key} width`);
      near(box.height, (1 - gap) * sheet.scale, `fill ${key} height`);
    }
    for (const [key, [x1, y1, x2, y2]] of Object.entries(borders)) {
      const ends = await mark(page, "border", key).evaluate(
        (element) => {
          const line = element as SVGLineElement;
          const matrix = line.getScreenCTM()!;
          return [0, line.getTotalLength()].map((length) => {
            const { x, y } = line.getPointAtLength(length).matrixTransform(matrix);
            return { x, y };
          });
        },
        null,
        { timeout: 1_000 },
      );
      for (const [index, want] of [spot(sheet, x1, y1), spot(sheet, x2, y2)].entries()) {
        near(ends[index]!.x, want.x, `border ${key} end ${index} across`);
        near(ends[index]!.y, want.y, `border ${key} end ${index} down`);
      }
    }
    for (const [text, [x, y]] of Object.entries(labels)) {
      // The hit box is centred on the label's position, whatever the glyph's own shape.
      const box = (await labelGroup(page, text).locator("rect.hit").boundingBox({ timeout: 1_000 }))!;
      const want = spot(sheet, x, y);
      near(box.x + box.width / 2, want.x, `label "${text}" across`);
      near(box.y + box.height / 2, want.y, `label "${text}" down`);
    }
  }).toPass({ timeout: 5_000 });
}

/** Expects the grid's own extent: the starting columns and rows with only the space between them. */
async function expectExtent(page: Page, sheet: Sheet, width: number, height: number): Promise<void> {
  await expect(async () => {
    const box = await gridBox(page);
    expect(Math.abs(box.width - width * sheet.scale), "grid width").toBeLessThan(1.5);
    expect(Math.abs(box.height - height * sheet.scale), "grid height").toBeLessThan(1.5);
  }).toPass({ timeout: 5_000 });
}

// ---- Actions ---------------------------------------------------------------------------------------------------

const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

async function pressTimes(page: Page, name: string, times: number): Promise<void> {
  for (let i = 0; i < times; i++) await press(page, name);
}

async function setup(page: Page): Promise<Sheet> {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  await zoomOutTo(page, COLS, ROWS, 3.5);
  return measureSheet(page);
}

async function copyStartToEnd(page: Page): Promise<void> {
  await page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Copy Start to End" }).click();
  await expect(stage(page)).toHaveAccessibleName("End drawing");
}

async function placeLabel(page: Page, sheet: Sheet, x: number, y: number, text: string): Promise<void> {
  await click(page, sheet, x, y);
  await expect(page.getByTestId("label-editor")).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(labelGroup(page, text)).toBeVisible();
}

const extraGap = (page: Page) => page.locator("#extra-gap");

async function chooseSpacing(page: Page): Promise<void> {
  await chooseTool(page, "Grid");
  await press(page, "Spacing");
}

/** Clicks by a boundary in Spacing mode, expects the space it already has, and changes it when asked. */
async function spaceAt(page: Page, sheet: Sheet, x: number, y: number, has: string, next?: string): Promise<void> {
  await click(page, sheet, x, y);
  await expect(extraGap(page)).toHaveValue(has);
  if (next !== undefined) await extraGap(page).fill(next);
}

test("clicks in inserted space never edit a neighbouring cell", async ({ page }, info) => {
  const sheet = await setup(page);
  await chooseSpacing(page);
  await spaceAt(page, sheet, 2, 1.5, "0", "1.5");
  const before = await saved(page, info, "gap-before");
  await press(page, "Cells");
  await click(page, sheet, 2.8, 1.5);
  await chooseTool(page, "Fill");
  await click(page, sheet, 2.1, 0.5);
  await chooseTool(page, "Region");
  await click(page, sheet, 3.3, 0.5);
  await chooseTool(page, "Border");
  await press(page, "Split");
  await click(page, sheet, 2.8, 1.5);
  expect(await saved(page, info, "gap-after")).toEqual(before);
});

// ---- Files -----------------------------------------------------------------------------------------------------

const saved = async (page: Page, info: TestInfo, name: string): Promise<SavedDesign> =>
  (await save(page, info.outputPath(`${name}.json`))).design;

const sorted = (items: readonly string[]): string[] => [...items].sort();
const keys = (record: Record<string, unknown>): string[] => sorted(Object.keys(record));
/** A file may leave out the list for a direction with no extra space. */
const gaps = ({ grid: { layout } }: SavedDesign) => ({ columns: layout.columnGaps ?? {}, rows: layout.rowGaps ?? {} });

/** Opens a saved file where nothing is shared with the page that saved it, and expects it to save unchanged. */
async function reopened(
  page: Page,
  browser: Browser,
  info: TestInfo,
  name: string,
  check: (other: Page, sheet: Sheet) => Promise<void>,
): Promise<void> {
  const design = await saved(page, info, name);
  const fresh = await freshPage(browser, VIEWPORT, new URL("./", page.url()).href);
  try {
    await openDesigner(fresh.page);
    await open(fresh.page, info.outputPath(`${name}.json`));
    await expect(notice(fresh.page)).toContainText("Opened");
    await expect(stage(fresh.page)).toHaveAccessibleName("Start drawing");
    await check(fresh.page, await measureSheet(fresh.page));
    expect(await saved(fresh.page, info, `${name}-again`)).toEqual(design);
  } finally {
    await fresh.context.close();
  }
}

// ---- Marks beside the grid -------------------------------------------------------------------------------------

test("fills and borders beside the grid add no cells and outlast cuts elsewhere, Fit and reopening", async ({ page, browser }, info) => {
  let sheet = await setup(page);
  const prompts: string[] = [];
  page.on("dialog", (dialog) => {
    prompts.push(dialog.message());
    void dialog.dismiss();
  });

  // A pair of cells well clear of the grid, a run that enters it from the left, and one cell off to the right.
  await chooseTool(page, "Fill");
  await trace(page, sheet, [-2.5, -1.5], [-1.5, -1.5]);
  await trace(page, sheet, [-0.5, 0.5], [1.5, 0.5]);
  await click(page, sheet, 6.5, 1.5);
  // Two lines that touch no cell of the grid.
  await chooseTool(page, "Border");
  await trace(page, sheet, [-3, 4], [-3, 6]);
  await trace(page, sheet, [5, -1], [7, -1]);

  const outside: Shown = {
    faces: { "-3,-2": [-3, -2], "-2,-2": [-2, -2], "-1,0": [-1, 0], "0,0": [0, 0], "1,0": [1, 0], "6,1": [6, 1] },
    borders: {
      "v,-3,4": [-3, 4, -3, 5],
      "v,-3,5": [-3, 5, -3, 6],
      "h,5,-1": [5, -1, 6, -1],
      "h,6,-1": [6, -1, 7, -1],
    },
  };
  const drawn = await saved(page, info, "drawn");
  expect(keys(drawn.start.fills)).toEqual(keys(outside.faces!));
  expect(keys(drawn.start.borders)).toEqual(keys(outside.borders!));
  expect(drawn.grid.layout).toEqual({ gap: 0, added: [], removed: [] });
  await expectShown(page, sheet, outside);

  // Cutting two empty cells has nothing to ask about and leaves the marks on both drawings.
  await copyStartToEnd(page);
  await chooseTool(page, "Grid");
  await trace(page, sheet, [2.5, 1.5], [3.5, 1.5]);
  const cut = await saved(page, info, "cut");
  expect(sorted(cut.grid.layout.removed)).toEqual(["2,1", "3,1"]);
  expect(cut.grid.layout.added).toEqual([]);
  expect(cut.start).toEqual(drawn.start);
  expect(cut.end).toEqual(drawn.start);
  expect(prompts).toEqual([]);
  await expectShown(page, sheet, outside);

  // A stroke passes over the hole and carries on across the sheet beyond it.
  await chooseTool(page, "Fill");
  await trace(page, sheet, [1.5, 1.5], [5.5, 1.5]);
  await chooseTool(page, "Border");
  await trace(page, sheet, [3, 0], [3, 3]);
  const crossed = await saved(page, info, "crossed");
  expect(keys(crossed.end!.fills)).toEqual(sorted([...keys(drawn.start.fills), "1,1", "4,1", "5,1"]));
  expect(keys(crossed.end!.borders)).toEqual(sorted([...keys(drawn.start.borders), "v,3,0", "v,3,2"]));
  expect(crossed.start).toEqual(drawn.start);

  // Fit frames the marks, not just the grid.
  await showSide(page, "Start");
  const extremes = () => [spot(sheet, -3, -2), spot(sheet, 7, -1), spot(sheet, 7, 2), spot(sheet, -3, 6)];
  await pressTimes(page, "Zoom in", 4);
  sheet = await measureSheet(page);
  expect(await onCanvas(page, extremes()), "zoomed past the marks").toBe(false);
  await press(page, "Fit");
  sheet = await measureSheet(page);
  expect(await onCanvas(page, extremes()), "marks in view after Fit").toBe(true);
  await expectShown(page, sheet, outside);

  await reopened(page, browser, info, "kept", async (other, view) => {
    expect(await onCanvas(other, [spot(view, -3, -2), spot(view, 7, -1), spot(view, -3, 6)]), "marks in view").toBe(true);
    await expect(layer(other, "fill")).toHaveCount(6);
    await expectShown(other, view, outside);
    await showSide(other, "End");
    await expect(layer(other, "fill")).toHaveCount(9);
    await expectShown(other, view, outside);
  });
});

// ---- Space at one boundary -------------------------------------------------------------------------------------

test("space between two columns parts both drawings, keeps the pointer on target and undoes as one step", async ({ page }, info) => {
  const sheet = await setup(page);
  await chooseTool(page, "Fill");
  for (const [x, y] of [[0.5, 0.5], [1.5, 1.5], [2.5, 1.5], [5.5, 1.5], [-1.5, 1.5]] as const) {
    await click(page, sheet, x, y);
  }
  await chooseTool(page, "Border");
  await trace(page, sheet, [2, 1], [2, 2]);
  await trace(page, sheet, [6, 0], [6, 1]);
  await chooseTool(page, "Text");
  await placeLabel(page, sheet, 2, 1.5, "<");
  await placeLabel(page, sheet, 3.5, 2.5, "R");
  await copyStartToEnd(page);
  const before = await saved(page, info, "before");
  expect(before.start.labels.map(({ text, x, y }) => [text, x, y])).toEqual([["<", 2, 1.5], ["R", 3.5, 2.5]]);

  const together: Shown = {
    faces: { "0,0": [0, 0], "1,1": [1, 1], "2,1": [2, 1], "5,1": [5, 1], "-2,1": [-2, 1] },
    borders: { "v,2,1": [2, 1, 2, 2], "v,6,0": [6, 0, 6, 1] },
    labels: { "<": [2, 1.5], R: [3.5, 2.5] },
  };
  // Everything past the boundary moves right, marks on the blank sheet too. What sits on it is centred in the space.
  const apart: Shown = {
    faces: { "0,0": [0, 0], "1,1": [1, 1], "2,1": [3.5, 1], "5,1": [6.5, 1], "-2,1": [-2, 1] },
    borders: { "v,2,1": [2.75, 1, 2.75, 2], "v,6,0": [7.5, 0, 7.5, 1] },
    labels: { "<": [2.75, 1.5], R: [5, 2.5] },
  };
  const expectBoth = async (shown: Shown, width: number) => {
    for (const side of ["Start", "End"] as const) {
      await showSide(page, side);
      expect(await measureSheet(page), "the first cell and the zoom stay put").toEqual(sheet);
      await expectExtent(page, sheet, width, ROWS);
      await expectShown(page, sheet, shown);
    }
  };
  await expectBoth(together, COLS);

  // A click a little to one side of the line still means that line.
  await chooseSpacing(page);
  await click(page, sheet, 2.06, 1.5);
  await expect(extraGap(page)).toHaveValue("0");
  for (const [name, value] of [["min", 0], ["max", 3], ["step", 0.05]] as const) {
    expect(Number(await extraGap(page).getAttribute(name)), name).toBe(value);
  }
  await extraGap(page).fill("1.5");
  await expectBoth(apart, COLS + 1.5);
  const spaced = await saved(page, info, "spaced");
  expect(gaps(spaced)).toEqual({ columns: { "2": 1.5 }, rows: {} });
  expect(spaced.grid).toMatchObject({ cols: COLS, rows: ROWS, layout: { gap: 0, added: [], removed: [] } });
  expect([spaced.start, spaced.end]).toEqual([before.start, before.end]);

  // Every tool works where things are shown: past the space, before it, across it and in the middle of it.
  await chooseTool(page, "Fill");
  await click(page, sheet, 5, 0.5);
  await click(page, sheet, -1.5, 0.5);
  await trace(page, sheet, [0.5, 2.5], [4, 2.5]);
  await chooseTool(page, "Border");
  await trace(page, sheet, [4.5, 2], [4.5, 3]);
  await chooseTool(page, "Text");
  await placeLabel(page, sheet, 2.75, 0.5, "m");
  const aimed = await saved(page, info, "aimed");
  expect(keys(aimed.end!.fills)).toEqual(sorted([...keys(before.end!.fills), "3,0", "-2,0", "0,2", "1,2", "2,2"]));
  expect(keys(aimed.end!.borders)).toEqual(sorted([...keys(before.end!.borders), "v,3,2"]));
  expect(aimed.end!.labels.find(({ text }) => text === "m")).toMatchObject({ x: 2, y: 0.5 });
  expect(aimed.start).toEqual(before.start);
  await expectShown(page, sheet, {
    faces: { "3,0": [4.5, 0], "-2,0": [-2, 0], "1,2": [1, 2], "2,2": [3.5, 2] },
    borders: { "v,3,2": [4.5, 2, 4.5, 3] },
    labels: { m: [2.75, 0.5] },
  });

  // So does Spacing: the next boundary is where it is shown, and each one shows its own space when chosen again.
  await chooseSpacing(page);
  await spaceAt(page, sheet, 4.5, 0.5, "0", "0.5");
  await expectShown(page, sheet, { faces: { "2,1": [3.5, 1], "3,0": [5, 0], "5,1": [7, 1] }, labels: { R: [5.5, 2.5] } });
  await spaceAt(page, sheet, 2.75, 2.5, "1.5");
  await spaceAt(page, sheet, 4.75, 2.5, "0.5");
  const two = await saved(page, info, "two");
  expect(gaps(two)).toEqual({ columns: { "2": 1.5, "3": 0.5 }, rows: {} });

  await press(page, "Undo");
  expect(await saved(page, info, "undone-second")).toEqual(aimed);
  // The label, the line, the run and the two clicks, then the space itself.
  await pressTimes(page, "Undo", 5);
  expect(await saved(page, info, "undone-marks")).toEqual(spaced);
  await expectBoth(apart, COLS + 1.5);
  await press(page, "Undo");
  expect(await saved(page, info, "undone-space")).toEqual(before);
  await expectBoth(together, COLS);
  await press(page, "Redo");
  expect(await saved(page, info, "redone")).toEqual(spaced);
  await expectBoth(apart, COLS + 1.5);
});

test("space before the first column or row pushes the sheet there outward, beside the general gap, and reopens", async ({ page, browser }, info) => {
  let sheet = await setup(page);
  await chooseTool(page, "Fill");
  await trace(page, sheet, [-1.5, 0.5], [0.5, 0.5]);
  for (const y of [-0.5, 1.5, 2.5]) await click(page, sheet, 0.5, y);
  await chooseTool(page, "Border");
  await trace(page, sheet, [2, 0], [3, 0]);
  await chooseTool(page, "Text");
  await placeLabel(page, sheet, 0, 1.5, "z");
  const before = await saved(page, info, "before");
  expect(keys(before.start.fills)).toEqual(sorted(["-2,0", "-1,0", "0,0", "0,-1", "0,1", "0,2"]));
  expect(keys(before.start.borders)).toEqual(["h,2,0"]);

  // The line before the first column moves what is left of it, not the column, and the grid is no wider.
  await chooseSpacing(page);
  await spaceAt(page, sheet, 0, 0.5, "0", "1");
  await expectShown(page, sheet, {
    faces: { "-2,0": [-3, 0], "-1,0": [-2, 0], "0,0": [0, 0], "0,1": [0, 1] },
    labels: { z: [-0.5, 1.5] },
  });
  await expectExtent(page, sheet, COLS, ROWS);

  // The line one further out, where it is now shown.
  await spaceAt(page, sheet, -2, 0.5, "0", "0.5");
  // Rows, from beside a horizontal line: before the first, then between the second and third.
  await spaceAt(page, sheet, 0.5, 0, "0", "0.75");
  await spaceAt(page, sheet, 0.5, 2.06, "0", "0.5");
  const spread: Shown = {
    faces: {
      "-2,0": [-3.5, 0],
      "-1,0": [-2, 0],
      "0,-1": [0, -1.75],
      "0,0": [0, 0],
      "0,1": [0, 1],
      "0,2": [0, 2.5],
    },
    borders: { "h,2,0": [2, -0.375, 3, -0.375] },
    labels: { z: [-0.5, 1.5] },
  };
  await expectShown(page, sheet, spread);
  await expectExtent(page, sheet, COLS, ROWS + 0.5);
  expect(await measureSheet(page), "the first cell and the zoom stay put").toEqual(sheet);

  // The general gap still insets every cell in place, and neither control changes the other's value.
  await page.locator("#gap").fill("0.25");
  await expectShown(page, sheet, { faces: spread.faces, labels: spread.labels }, 0.25);
  const spaced = await saved(page, info, "spaced");
  expect(gaps(spaced)).toEqual({ columns: { "-1": 0.5, "0": 1 }, rows: { "0": 0.75, "2": 0.5 } });
  expect(spaced.grid.layout).toMatchObject({ gap: 0.25, added: [], removed: [] });
  expect(spaced.start).toEqual(before.start);

  // Fit allows for how far the marks have moved.
  const extremes = (view: Sheet) => [spot(view, -3.5, -1.75), spot(view, COLS, ROWS + 0.5)];
  await pressTimes(page, "Zoom in", 5);
  expect(await onCanvas(page, extremes(await measureSheet(page))), "zoomed past the marks").toBe(false);
  await press(page, "Fit");
  sheet = await measureSheet(page);
  expect(await onCanvas(page, extremes(sheet)), "marks in view after Fit").toBe(true);

  await reopened(page, browser, info, "spread", async (other, view) => {
    await expectExtent(other, view, COLS, ROWS + 0.5);
    await expectShown(other, view, { faces: spread.faces, labels: spread.labels }, 0.25);
    await chooseSpacing(other);
    await spaceAt(other, view, -0.5, 0.5, "1");
    await spaceAt(other, view, 0.5, 2.25, "0.5");
  });

  // Four spaces and one general gap are five steps.
  await pressTimes(page, "Undo", 5);
  expect(await saved(page, info, "undone")).toEqual(before);
});
