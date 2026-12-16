import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  at,
  chooseTool,
  drag,
  freshPage,
  newDesign,
  notice,
  open,
  openDesigner,
  save,
  showSide,
  stage,
  waitForStableGrid,
  type Grid,
} from "./helpers";

const COLS = 6;
const ROWS = 4;
const VIEWPORT = { width: 1440, height: 900 };

const DARK_FILL = "#232B38";
/** The darkest ink swatch. It is the same colour as the dark fill, so text that keeps it there stays dark. */
const DARK_INK = "#232B38";
const PALE_FILL = "#FFF2A8";
const WHITE = "rgb(255, 255, 255)";

test.use({ viewport: VIEWPORT });

// ---- Version 3 files -------------------------------------------------------------------------------------------

type Region = { cells: string[]; color: string };
type Line = { x1: number; y1: number; x2: number; y2: number; color: string; width: number };
type Drawing = {
  fills: Record<string, string>;
  borders: Record<string, { color: string; width: number; notch?: "positive" | "negative" }>;
  labels: { id: string; x: number; y: number; text: string; color: string; size: number; placement?: string }[];
  regions: Region[];
  diagonals: Record<string, { direction: "/" | "\\"; color: string; width: number }>;
  lines: Line[];
};
type Design = {
  version: number;
  grid: { kind: string; cols: number; rows: number; layout: { added: string[]; removed: string[]; gap: number } };
  start: Drawing;
  end: Drawing | null;
};

async function saved(page: Page, info: TestInfo, name: string): Promise<Design> {
  const { design } = await save(page, info.outputPath(`${name}.json`));
  return design as unknown as Design;
}

const sorted = (items: readonly string[]): string[] => [...items].sort();
/** Each region's cells, without the order that regions and cells were drawn in. */
const regionCells = (drawing: Drawing): string[][] =>
  drawing.regions.map((region) => sorted(region.cells)).sort((a, b) => a.join(" ").localeCompare(b.join(" ")));

// ---- Controls --------------------------------------------------------------------------------------------------

const inspector = (page: Page): Locator => page.getByRole("complementary", { name: "Inspector" });
const control = (page: Page, name: string): Locator => inspector(page).getByRole("button", { name, exact: true });
const undo = (page: Page) => page.getByRole("button", { name: "Undo", exact: true }).click();
const borderTool = (page: Page): Locator =>
  page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name: /^Border \(/ });

async function chooseRegion(page: Page): Promise<void> {
  const button = page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name: "Region (R)", exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

/** Chooses Border and then one of its modes. */
async function chooseMode(page: Page, mode: "Split" | "Notch" | "Line"): Promise<void> {
  await chooseTool(page, "Border");
  await control(page, mode).click();
  await expect(control(page, mode)).toHaveAttribute("aria-pressed", "true");
}

async function chooseColour(page: Page, name: string): Promise<void> {
  const swatch = inspector(page).getByRole("radio", { name, exact: true });
  await swatch.click();
  await expect(swatch).toHaveAttribute("aria-checked", "true");
}

// ---- Canvas ----------------------------------------------------------------------------------------------------

const layer = (page: Page, name: string): Locator => stage(page).locator(`[data-layer='${name}']`);
const labelGroup = (page: Page, text: string): Locator =>
  layer(page, "label").filter({ has: page.getByText(text, { exact: true }) });

async function setup(page: Page): Promise<Grid> {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  return waitForStableGrid(page, COLS, ROWS);
}

async function click(page: Page, grid: Grid, x: number, y: number): Promise<void> {
  const point = at(grid, x, y);
  await page.mouse.click(point.x, point.y);
}

async function placeLabel(page: Page, grid: Grid, x: number, y: number, text: string): Promise<void> {
  await click(page, grid, x, y);
  await expect(page.getByTestId("label-editor")).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(labelGroup(page, text)).toBeVisible();
}

/** Fills the cell at a position with one of the Fill swatches. */
async function paint(page: Page, grid: Grid, x: number, y: number, swatch: string): Promise<void> {
  await chooseTool(page, "Fill");
  await chooseColour(page, swatch);
  await click(page, grid, x, y);
  await expect(
    stage(page).locator(`[data-layer='fill'][data-key='${Math.floor(x)},${Math.floor(y)}']`),
  ).toHaveAttribute("data-color", new RegExp(`^${swatch}$`, "i"));
}

async function expectWhiteInk(page: Page, text: string): Promise<void> {
  await expect(labelGroup(page, text).locator("text")).toHaveCSS("fill", WHITE);
}

/** The exact dark ink is the designer's choice, so this asks only that the text is drawn in a dark colour. */
async function expectDarkInk(page: Page, text: string): Promise<void> {
  const brightest = () =>
    labelGroup(page, text)
      .locator("text")
      .evaluate((element) => Math.max(...(getComputedStyle(element).fill.match(/\d+/g) ?? ["255"]).map(Number)));
  await expect.poll(brightest, { message: `brightest channel of "${text}"` }).toBeLessThan(100);
}

// ---- Regions ---------------------------------------------------------------------------------------------------

test("dragging a region across others takes only the crossed cells, stays selected and undoes as one step", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseRegion(page);
  await drag(page, [at(grid, 2.5, 0.5), at(grid, 2.5, 2.5)]);
  await click(page, grid, 4.5, 1.5);
  const before = await saved(page, info, "before");
  expect(regionCells(before.start)).toEqual([["2,0", "2,1", "2,2"], ["4,1"]]);

  // Row 1 runs through the middle of one region and over the whole of the other.
  await drag(page, [at(grid, 0.5, 1.5), at(grid, 5.5, 1.5)]);
  const crossed = await saved(page, info, "crossed");
  expect(regionCells(crossed.start)).toEqual([["0,1", "1,1", "2,1", "3,1", "4,1", "5,1"], ["2,0", "2,2"]]);
  await expect(layer(page, "region")).toHaveCount(2);

  await undo(page);
  expect((await saved(page, info, "undone")).start).toEqual(before.start);

  // Deleting the selection removes the region just dragged, although an emptied one went from the list before it.
  await drag(page, [at(grid, 0.5, 1.5), at(grid, 5.5, 1.5)]);
  await control(page, "Delete region").click();
  expect(regionCells((await saved(page, info, "deleted")).start)).toEqual([["2,0", "2,2"]]);
});

test("backing up a region drag gives the cells back to the regions they came from", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseRegion(page);
  await drag(page, [at(grid, 2.5, 0.5), at(grid, 2.5, 2.5)]);
  await click(page, grid, 4.5, 1.5);
  const before = await saved(page, info, "before");

  await drag(page, [at(grid, 0.5, 1.5), at(grid, 5.5, 1.5), at(grid, 1.5, 1.5)]);
  const reversed = await saved(page, info, "reversed");
  expect(regionCells(reversed.start)).toEqual([["0,1", "1,1"], ["2,0", "2,1", "2,2"], ["4,1"]]);

  await undo(page);
  expect((await saved(page, info, "undone")).start).toEqual(before.start);
});

test("New region starts a separate region inside an existing one", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseRegion(page);
  await drag(page, [at(grid, 1.5, 1.5), at(grid, 4.5, 1.5)]);
  const before = await saved(page, info, "before");
  expect(regionCells(before.start)).toEqual([["1,1", "2,1", "3,1", "4,1"]]);

  await control(page, "New region").click();
  await drag(page, [at(grid, 2.5, 1.5), at(grid, 2.5, 3.5)]);
  const split = await saved(page, info, "split");
  expect(regionCells(split.start)).toEqual([["1,1", "3,1", "4,1"], ["2,1", "2,2", "2,3"]]);

  await undo(page);
  expect((await saved(page, info, "undone")).start).toEqual(before.start);
});

// Visiting an End that has no drawing unmounts the canvas, which once put its key handler after the app's (#77).
for (const remounted of [false, true]) {
  const when = remounted ? "after visiting an empty End" : "on a canvas that was never remounted";
  test(`Escape cancels a region drag and keeps the region selected ${when}`, async ({ page }, info) => {
    const grid = await setup(page);
    await chooseRegion(page);
    await drag(page, [at(grid, 1.5, 1.5), at(grid, 2.5, 1.5)]);
    if (remounted) {
      await showSide(page, "End");
      await expect(page.getByTestId("drawing-canvas")).toHaveCount(0);
      await showSide(page, "Start");
      expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(grid);
      await click(page, grid, 1.5, 1.5);
    }
    const selected = stage(page).locator("[data-layer='region'][data-selected='true']");
    await expect(selected).toHaveCount(1);
    const outline = (await selected.getAttribute("d"))!;

    const [from, to] = [at(grid, 2.5, 1.5), at(grid, 4.5, 1.5)];
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await expect(selected).not.toHaveAttribute("d", outline);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(selected).toHaveAttribute("d", outline);
    await expect(control(page, "Delete region")).toBeVisible();

    // The selection is still the target, so Shift adds a cell that does not touch it.
    await page.keyboard.down("Shift");
    await click(page, grid, 4.5, 3.5);
    await page.keyboard.up("Shift");
    expect(regionCells((await saved(page, info, "added")).start)).toEqual([["1,1", "2,1", "4,3"]]);

    // With no drag under way, Escape clears the selection.
    await page.keyboard.press("Escape");
    await expect(selected).toHaveCount(0);
    await expect(control(page, "Delete region")).toHaveCount(0);
  });
}

// ---- Auto ink --------------------------------------------------------------------------------------------------

test("Auto ink is on for new text, which turns white on a dark fill and dark again on a pale one", async ({ page }) => {
  const grid = await setup(page);
  await chooseTool(page, "Text");
  await expect(control(page, "Auto ink")).toHaveAttribute("aria-pressed", "true");
  await placeLabel(page, grid, 1.5, 1.5, "8");
  await expectDarkInk(page, "8");

  await paint(page, grid, 1.5, 1.5, DARK_FILL);
  await expectWhiteInk(page, "8");
  await paint(page, grid, 1.5, 1.5, PALE_FILL);
  await expectDarkInk(page, "8");

  // Undoing the repaint brings the dark fill back, and the ink follows it.
  await undo(page);
  await expectWhiteInk(page, "8");
});

test("each label and region keeps its own Auto ink setting through saving and reopening", async ({ page, browser }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Text");
  await placeLabel(page, grid, 0.5, 0.5, "A");
  // A label stays selected once typed, so this chooses a colour for "M" and leaves "A" on Auto ink.
  await placeLabel(page, grid, 1.5, 0.5, "M");
  await chooseColour(page, DARK_INK);
  await expect(control(page, "Auto ink")).toHaveAttribute("aria-pressed", "false");

  await chooseRegion(page);
  await expect(control(page, "Auto ink")).toHaveAttribute("aria-pressed", "true");
  await drag(page, [at(grid, 0.5, 2.5), at(grid, 1.5, 2.5)]);
  await drag(page, [at(grid, 3.5, 2.5), at(grid, 4.5, 2.5)]);
  await chooseColour(page, DARK_INK);
  await expect(control(page, "Auto ink")).toHaveAttribute("aria-pressed", "false");

  const path = info.outputPath("ink.json");
  const { design } = await save(page, path);
  const fresh = await freshPage(browser, VIEWPORT, new URL("./", page.url()).href);
  try {
    const other = fresh.page;
    await openDesigner(other);
    await open(other, path);
    await expect(notice(other)).toContainText("Opened");
    const reopened = await waitForStableGrid(other, COLS, ROWS);
    expect((await save(other, info.outputPath("again.json"))).design).toEqual(design);

    await chooseRegion(other);
    await click(other, reopened, 0.5, 2.5);
    await expect(control(other, "Auto ink")).toHaveAttribute("aria-pressed", "true");
    await click(other, reopened, 3.5, 2.5);
    await expect(control(other, "Auto ink")).toHaveAttribute("aria-pressed", "false");

    // Only the label still on Auto ink answers to a fill painted after reopening.
    await paint(other, reopened, 0.5, 0.5, DARK_FILL);
    await paint(other, reopened, 1.5, 0.5, DARK_FILL);
    await expectWhiteInk(other, "A");
    await expectDarkInk(other, "M");
  } finally {
    await fresh.context.close();
  }
});

// ---- Corner clues ----------------------------------------------------------------------------------------------

test("one outline changes ink across fills and a side clue stays on the inset", async ({ page }) => {
  const grid = await setup(page);
  await paint(page, grid, 1.5, 1.5, DARK_FILL);
  await chooseRegion(page);
  await drag(page, [at(grid, 1.5, 1.5), at(grid, 2.5, 1.5)]);
  await control(page, "Add corner clue").click();
  await placeLabel(page, grid, 1.5, 1.09, "7");
  await chooseTool(page, "Select");
  await page.keyboard.press("Escape");
  const box = (await labelGroup(page, "7").locator(".backing").boundingBox())!;
  const top = at(grid, 1.5, 1);
  expect(Math.abs(box.x + box.width / 2 - top.x)).toBeLessThan(1.5);
  expect(box.y).toBeGreaterThan(top.y + grid.cellH * 0.025);
  expect(box.y).toBeLessThan(top.y + grid.cellH * 0.08);

  // Sample the lower two runs of dashes. Reading the painted pixels also tests the SVG clips.
  const corner = at(grid, 1, 1);
  const bytes = await page.screenshot({
    clip: { x: corner.x, y: corner.y, width: grid.cellW * 2, height: grid.cellH },
    scale: "css",
  });
  const counts = await page.evaluate(async (png) => {
    const img = new Image();
    img.src = "data:image/png;base64," + png;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return [0, 1].map((side) => {
      const { data } = ctx.getImageData(img.width * (side / 2 + 0.08), img.height * 0.84, img.width * 0.34, img.height * 0.13);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (side === 0 ? data[i]! > 245 : data[i]! < 10) n++;
      }
      return n;
    });
  }, bytes.toString("base64"));
  for (const n of counts) expect(n).toBeGreaterThan(5);
});

test("Add corner clue places text in the clicked quarter, on a backing that interrupts the region's outline", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseRegion(page);
  await drag(page, [at(grid, 1.5, 1.5), at(grid, 3.5, 1.5)]);
  const { start: before } = await saved(page, info, "before");

  await control(page, "Add corner clue").click();
  await expect(control(page, "Clue")).toHaveAttribute("aria-pressed", "true");
  await placeLabel(page, grid, 1.2, 1.2, "12");

  const clue = labelGroup(page, "12");
  await expect(clue).toHaveAttribute("data-placement", "clue");
  const backing = clue.locator("rect.backing");
  await expect(backing).toBeVisible();

  const box = (await backing.boundingBox())!;
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const [corner, middle] = [at(grid, 1, 1), at(grid, 1.5, 1.5)];
  expect(centre.x > corner.x && centre.x < middle.x, "clue in the left half of the cell").toBe(true);
  expect(centre.y > corner.y && centre.y < middle.y, "clue in the top half of the cell").toBe(true);

  // Part of the outline runs under the backing, which is drawn after the outline and before the text.
  const covers = await layer(page, "region").evaluate((path, { x, y, width, height }) => {
    if (!(path instanceof SVGGeometryElement)) throw new Error("The region's outline is not a shape.");
    const matrix = path.getScreenCTM()!;
    for (let along = 0; along < path.getTotalLength(); along++) {
      const point = path.getPointAtLength(along).matrixTransform(matrix);
      if (point.x > x && point.x < x + width && point.y > y && point.y < y + height) return true;
    }
    return false;
  }, box);
  expect(covers, "the backing covers part of the outline").toBe(true);
  const order = await stage(page)
    .locator("[data-layer='region'], [data-placement='clue'] rect.backing, [data-placement='clue'] text")
    .evaluateAll((elements) => elements.map((element) => element.localName));
  expect(order).toEqual(["path", "rect", "text"]);

  const { start } = await saved(page, info, "clue");
  expect(start.labels).toEqual([expect.objectContaining({ text: "12", x: 1.25, y: 1.25, placement: "clue" })]);
  expect(start.regions).toEqual(before.regions);
});

// ---- Border modes ----------------------------------------------------------------------------------------------

test("Border opens on Edges, its modes switch one at a time, and D goes straight to Split", async ({ page }) => {
  await setup(page);
  const modes = ["Edges", "Split", "Notch", "Line"];
  const expectMode = async (chosen: string) => {
    for (const mode of modes) await expect(control(page, mode)).toHaveAttribute("aria-pressed", String(mode === chosen));
  };
  await chooseTool(page, "Border");
  await expectMode("Edges");
  for (const mode of ["Split", "Notch", "Line", "Edges"]) {
    await control(page, mode).click();
    await expectMode(mode);
  }

  await chooseTool(page, "Select");
  await page.keyboard.press("d");
  await expect(borderTool(page)).toHaveAttribute("aria-pressed", "true");
  await expectMode("Split");
});

test("Standard text goes to the clicked half of a split cell, whichever way the split leans", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Split");
  await click(page, grid, 1.5, 1.5);
  await control(page, "Rising").click();
  await click(page, grid, 3.5, 1.5);
  await expect(layer(page, "diagonal")).toHaveCount(2);

  await chooseTool(page, "Text");
  await expect(control(page, "Standard")).toHaveAttribute("aria-pressed", "true");
  // Above and below the falling split, then above and below the rising one.
  await placeLabel(page, grid, 1.68, 1.32, "a");
  await placeLabel(page, grid, 1.32, 1.68, "b");
  await placeLabel(page, grid, 3.32, 1.32, "c");
  await placeLabel(page, grid, 3.68, 1.68, "d");
  // A cell without a split still takes its text in the middle.
  await placeLabel(page, grid, 4.6, 2.4, "e");

  const { start } = await saved(page, info, "split");
  expect(Object.fromEntries(Object.entries(start.diagonals).map(([key, { direction }]) => [key, direction]))).toEqual({
    "1,1": "\\",
    "3,1": "/",
  });
  const split = { placement: "split", size: 0.35 };
  expect(start.labels).toEqual([
    expect.objectContaining({ text: "a", x: 1.75, y: 1.25, ...split }),
    expect.objectContaining({ text: "b", x: 1.25, y: 1.75, ...split }),
    expect.objectContaining({ text: "c", x: 3.25, y: 1.25, ...split }),
    expect.objectContaining({ text: "d", x: 3.75, y: 1.75, ...split }),
    expect.objectContaining({ text: "e", x: 4.5, y: 2.5, size: 0.55 }),
  ]);
  expect(start.labels[4]!.placement).not.toBe("split");

  // Clicking a half again edits the text already there.
  await click(page, grid, 1.32, 1.68);
  await expect(page.getByTestId("label-editor")).toHaveValue("b");
});

test("Notch marks the edge nearest the click, pointing right or down unless Left / up is chosen", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Notch");
  // Just left of one vertical edge and just above one horizontal edge, so the side clicked cannot set the direction.
  await click(page, grid, 1.92, 1.5);
  await click(page, grid, 1.5, 2.92);
  await control(page, "Left / up").click();
  await click(page, grid, 4.08, 1.5);
  await click(page, grid, 4.5, 3.08);

  const { start } = await saved(page, info, "notches");
  expect(Object.fromEntries(Object.entries(start.borders).map(([key, { notch }]) => [key, notch]))).toEqual({
    "v,2,1": "positive",
    "h,1,3": "positive",
    "v,4,1": "negative",
    "h,4,3": "negative",
  });
});

test("crossing lines are kept separately, and drawing one again from its other end removes only that one", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Line");
  // Off the exact centres, which each end snaps to.
  await drag(page, [at(grid, 1.4, 0.6), at(grid, 3.6, 2.4)]);
  await drag(page, [at(grid, 3.4, 0.4), at(grid, 1.6, 2.6)]);
  const crossing = await saved(page, info, "crossing");
  expect(crossing.start.lines).toEqual([
    expect.objectContaining({ x1: 1.5, y1: 0.5, x2: 3.5, y2: 2.5 }),
    expect.objectContaining({ x1: 3.5, y1: 0.5, x2: 1.5, y2: 2.5 }),
  ]);

  await drag(page, [at(grid, 1.5, 2.5), at(grid, 3.5, 0.5)]);
  const removed = await saved(page, info, "removed");
  expect(removed.start.lines).toEqual([crossing.start.lines[0]]);

  await undo(page);
  expect((await saved(page, info, "undone")).start).toEqual(crossing.start);
});

test("clicking a free line after reopening removes only that line and one undo restores it", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Line");
  await drag(page, [at(grid, 0.21, 0.31), at(grid, 4.65, 3.47)], { alt: true });
  await drag(page, [at(grid, 1.5, 3.5), at(grid, 4.5, 0.5)]);
  const path = info.outputPath("free-line.json");
  const { design } = await save(page, path);
  await open(page, path);
  await expect(notice(page)).toContainText("Opened");
  await chooseMode(page, "Line");
  const reopened = await waitForStableGrid(page, COLS, ROWS);
  await click(page, reopened, 1.32, 1.10);
  const after = await saved(page, info, "one-line");
  expect(after.start.lines).toEqual([expect.objectContaining({ x1: 1.5, y1: 3.5, x2: 4.5, y2: 0.5 })]);
  await undo(page);
  expect((await saved(page, info, "restored-lines")).start).toEqual(design.start);
});

// ---- Files -----------------------------------------------------------------------------------------------------

test("a version 3 file describes its square grid apart from the drawings and reopens with every mark", async ({ page, browser }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Split");
  await click(page, grid, 0.5, 0.5);
  await chooseMode(page, "Notch");
  await click(page, grid, 3.05, 0.5);
  await chooseMode(page, "Line");
  await drag(page, [at(grid, 1.5, 2.5), at(grid, 4.5, 2.5)]);
  await chooseTool(page, "Text");
  await placeLabel(page, grid, 0.68, 0.32, "7");

  const path = info.outputPath("notation.json");
  const design = (await save(page, path)).design as unknown as Design;
  expect(design).toMatchObject({
    version: 3,
    grid: { kind: "square", cols: COLS, rows: ROWS, layout: { added: [], removed: [], gap: 0 } },
    end: null,
  });
  for (const moved of ["cols", "rows", "layout"]) expect(design).not.toHaveProperty(moved);
  expect(Object.keys(design.start.diagonals)).toEqual(["0,0"]);
  expect(design.start.borders["v,3,0"]?.notch).toBe("positive");
  expect(design.start.lines).toHaveLength(1);
  expect(design.start.labels).toEqual([expect.objectContaining({ text: "7", placement: "split" })]);

  const fresh = await freshPage(browser, VIEWPORT, new URL("./", page.url()).href);
  try {
    const other = fresh.page;
    await openDesigner(other);
    await open(other, path);
    await expect(notice(other)).toContainText("Opened");
    await expect(labelGroup(other, "7")).toBeVisible();
    expect(await saved(other, info, "again")).toEqual(design);
  } finally {
    await fresh.context.close();
  }
});
