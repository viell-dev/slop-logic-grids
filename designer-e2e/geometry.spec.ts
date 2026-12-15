import { expect, test, type Dialog, type Locator, type Page, type TestInfo } from "@playwright/test";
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
  type Point,
  type SavedDesign,
  type SavedDrawing,
} from "./helpers";

const COLS = 5;
const ROWS = 5;
const VIEWPORT = { width: 1440, height: 900 };

test.use({ viewport: VIEWPORT });

// ---- Version 2 files -------------------------------------------------------------------------------------------

type Layout = { added: string[]; removed: string[]; gap: number };
type ShapedDrawing = SavedDrawing & {
  regions: { cells: string[]; color: string }[];
  diagonals: Record<string, { direction: "/" | "\\"; color: string; width: number }>;
};
type ShapedDesign = Omit<SavedDesign, "start" | "end"> & {
  layout: Layout;
  start: ShapedDrawing;
  end: ShapedDrawing | null;
};

async function saved(page: Page, info: TestInfo, name: string): Promise<ShapedDesign> {
  const { design } = await save(page, info.outputPath(`${name}.json`));
  return design as ShapedDesign;
}

const sorted = (items: readonly string[]): string[] => [...items].sort();
const keys = (record: Record<string, unknown>): string[] => sorted(Object.keys(record));
/** The layout without the order its cells were edited in, which the file does not promise. */
const shape = ({ added, removed, gap }: Layout): Layout => ({ added: sorted(added), removed: sorted(removed), gap });
const regionCells = (drawing: ShapedDrawing): string[][] =>
  drawing.regions.map((region) => sorted(region.cells)).sort((a, b) => a.join(" ").localeCompare(b.join(" ")));

// ---- Controls --------------------------------------------------------------------------------------------------

async function chooseShapeTool(page: Page, name: "Grid" | "Region" | "Diagonal"): Promise<void> {
  const button = page
    .getByRole("toolbar", { name: "Tools" })
    .getByRole("button", { name: `${name} (${name.charAt(0)})`, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

const copyStartToEnd = async (page: Page): Promise<void> => {
  await page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Copy Start to End" }).click();
  await expect(stage(page)).toHaveAccessibleName("End drawing");
};

const layer = (page: Page, name: string): Locator => stage(page).locator(`[data-layer='${name}']`);
const fillRect = (page: Page, key: string): Locator => stage(page).locator(`[data-layer='fill'][data-key='${key}']`);
const labelGroup = (page: Page, text: string): Locator =>
  layer(page, "label").filter({ has: page.getByText(text, { exact: true }) });

async function click(page: Page, grid: Grid, x: number, y: number): Promise<void> {
  const point = at(grid, x, y);
  await page.mouse.click(point.x, point.y);
}

async function shiftDrag(page: Page, points: Point[]): Promise<void> {
  await page.keyboard.down("Shift");
  await drag(page, points);
  await page.keyboard.up("Shift");
}

async function placeLabel(page: Page, grid: Grid, x: number, y: number, text: string): Promise<void> {
  await click(page, grid, x, y);
  await expect(page.getByTestId("label-editor")).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(labelGroup(page, text)).toBeVisible();
}

/** Runs an action that must raise exactly the given native dialogs, answering each one the same way. */
async function withDialogs(page: Page, expected: "confirm"[], accept: boolean, action: () => Promise<void>): Promise<void> {
  const seen: string[] = [];
  const answer = async (dialog: Dialog) => {
    seen.push(dialog.type());
    await (accept ? dialog.accept() : dialog.dismiss());
  };
  page.on("dialog", answer);
  try {
    await action();
    await expect.poll(() => seen).toEqual(expected);
  } finally {
    page.off("dialog", answer);
  }
}
const accepting = (page: Page, action: () => Promise<void>) => withDialogs(page, ["confirm"], true, action);
const declining = (page: Page, action: () => Promise<void>) => withDialogs(page, ["confirm"], false, action);
const unprompted = (page: Page, action: () => Promise<void>) => withDialogs(page, [], false, action);

// ---- View ------------------------------------------------------------------------------------------------------

async function onCanvas(page: Page, points: Point[]): Promise<boolean> {
  const box = (await page.getByTestId("drawing-canvas").boundingBox())!;
  return points.every(({ x, y }) => x >= box.x && y >= box.y && x <= box.x + box.width && y <= box.y + box.height);
}

async function newSheet(page: Page): Promise<Grid> {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  return waitForStableGrid(page, COLS, ROWS);
}

/** Zooms out until this many cells beyond every side of the core grid are within reach of the mouse. */
async function zoomOutTo(page: Page, reach: number): Promise<Grid> {
  let grid = await waitForStableGrid(page, COLS, ROWS);
  const corners = () => [at(grid, -reach, -reach), at(grid, COLS + reach, ROWS + reach)];
  for (let step = 0; step < 8 && !(await onCanvas(page, corners())); step++) {
    await press(page, "Zoom out");
    grid = await waitForStableGrid(page, COLS, ROWS);
  }
  expect(await onCanvas(page, corners()), `${reach} cells around the grid are on the canvas`).toBe(true);
  return grid;
}

async function setup(page: Page): Promise<Grid> {
  await newSheet(page);
  return zoomOutTo(page, 3.5);
}

type Box = { x: number; y: number; width: number; height: number };
const centre = (box: Box): Point => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const cellBox = async (page: Page, key: string): Promise<Box> => (await fillRect(page, key).boundingBox())!;

/**
 * Expects the fills in 1,1, 2,1 and 1,2 to stay centred on their places in the core grid and to stand the given part
 * of a cell apart, within pixel rounding.
 */
async function expectSpacing(page: Page, grid: Grid, gap: number): Promise<void> {
  await expect(async () => {
    const [cell, right, below] = [await cellBox(page, "1,1"), await cellBox(page, "2,1"), await cellBox(page, "1,2")];
    expect(Math.abs(right.x - (cell.x + cell.width) - gap * grid.cellW), "space between columns").toBeLessThan(2.5);
    expect(Math.abs(below.y - (cell.y + cell.height) - gap * grid.cellH), "space between rows").toBeLessThan(2.5);
    for (const [box, x, y] of [[cell, 1.5, 1.5], [right, 2.5, 1.5], [below, 1.5, 2.5]] as const) {
      const [shown, place] = [centre(box), at(grid, x, y)];
      expect(Math.abs(shown.x - place.x), "column centre").toBeLessThan(2);
      expect(Math.abs(shown.y - place.y), "row centre").toBeLessThan(2);
    }
  }).toPass({ timeout: 5_000 });
}

/** The middle and slope of every diagonal as drawn on screen. */
const drawnDiagonals = (page: Page) =>
  layer(page, "diagonal").evaluateAll((elements) =>
    elements.map((element) => {
      const line =
        element instanceof SVGGeometryElement ? element : element.querySelector<SVGGeometryElement>("line, path, polyline");
      if (!line) throw new Error("A diagonal has no line.");
      const matrix = line.getScreenCTM()!;
      const from = line.getPointAtLength(0).matrixTransform(matrix);
      const to = line.getPointAtLength(line.getTotalLength()).matrixTransform(matrix);
      return {
        x: (from.x + to.x) / 2,
        y: (from.y + to.y) / 2,
        slope: (to.x - from.x) * (to.y - from.y) > 0 ? "falling" : "rising",
      };
    }),
  );

async function expectDiagonalAt(page: Page, middle: Point, slope: "falling" | "rising"): Promise<void> {
  const near = (await drawnDiagonals(page)).filter(
    ({ x, y }) => Math.abs(x - middle.x) < 2.5 && Math.abs(y - middle.y) < 2.5,
  );
  expect(near.map((line) => line.slope)).toEqual([slope]);
}

// ---- Grid ------------------------------------------------------------------------------------------------------

test("Grid adds cells from empty space, removes cells from the grid, and undoes each drag as one step", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseShapeTool(page, "Grid");

  const steps: { name: string; act: () => Promise<void>; added: string[]; removed: string[] }[] = [
    {
      name: "a click outside adds a cell",
      act: () => click(page, grid, -0.5, 0.5),
      added: ["-1,0"],
      removed: [],
    },
    {
      name: "a drag outside adds a row",
      act: () => drag(page, [at(grid, 0.5, -0.5), at(grid, 2.5, -0.5)]),
      added: ["-1,0", "0,-1", "1,-1", "2,-1"],
      removed: [],
    },
    {
      name: "a drag over core cells removes them",
      act: () => drag(page, [at(grid, 1.5, 1.5), at(grid, 3.5, 1.5)]),
      added: ["-1,0", "0,-1", "1,-1", "2,-1"],
      removed: ["1,1", "2,1", "3,1"],
    },
    {
      name: "a removing drag adds nothing past the edge",
      act: () => drag(page, [at(grid, 4.5, 3.5), at(grid, 6.5, 3.5)]),
      added: ["-1,0", "0,-1", "1,-1", "2,-1"],
      removed: ["1,1", "2,1", "3,1", "4,3"],
    },
    {
      name: "an adding drag removes nothing inside the grid",
      act: () => drag(page, [at(grid, -1.5, 4.5), at(grid, 0.5, 4.5)]),
      added: ["-1,0", "-1,4", "-2,4", "0,-1", "1,-1", "2,-1"],
      removed: ["1,1", "2,1", "3,1", "4,3"],
    },
    {
      name: "a click in a hole puts the core cell back",
      act: () => click(page, grid, 2.5, 1.5),
      added: ["-1,0", "-1,4", "-2,4", "0,-1", "1,-1", "2,-1"],
      removed: ["1,1", "3,1", "4,3"],
    },
    {
      name: "a click on an added cell takes it away",
      act: () => click(page, grid, -0.5, 0.5),
      added: ["-1,4", "-2,4", "0,-1", "1,-1", "2,-1"],
      removed: ["1,1", "3,1", "4,3"],
    },
  ];

  // Nothing is drawn yet, so no change to the shape needs confirming.
  await unprompted(page, async () => {
    for (const [index, step] of steps.entries()) {
      await step.act();
      const { layout } = await saved(page, info, `step-${index}`);
      expect(shape(layout), step.name).toEqual({ added: sorted(step.added), removed: sorted(step.removed), gap: 0 });
    }
  });
  // The core keeps its size and place whatever happens around it.
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(grid);

  for (let index = steps.length - 1; index >= 0; index--) {
    await press(page, "Undo");
    const before = steps[index - 1] ?? { added: [], removed: [] };
    const { layout } = await saved(page, info, `undo-${index}`);
    expect(shape(layout), `undo: ${steps[index]!.name}`).toEqual({
      added: sorted(before.added),
      removed: sorted(before.removed),
      gap: 0,
    });
  }
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
});

test("Shift drags a rectangle of cells in or out, whichever corner it starts from", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseShapeTool(page, "Grid");

  // A separate clue block above and to the left of the core.
  await shiftDrag(page, [at(grid, -2.5, -1.5), at(grid, -1.5, -0.5)]);
  const block = ["-3,-2", "-2,-2", "-3,-1", "-2,-1"];
  expect(shape((await saved(page, info, "block")).layout)).toEqual({ added: sorted(block), removed: [], gap: 0 });

  // The middle of the core.
  await shiftDrag(page, [at(grid, 1.5, 1.5), at(grid, 3.5, 3.5)]);
  const middle = ["1,1", "2,1", "3,1", "1,2", "2,2", "3,2", "1,3", "2,3", "3,3"];
  const hollow = await saved(page, info, "hollow");
  expect(shape(hollow.layout)).toEqual({ added: sorted(block), removed: sorted(middle), gap: 0 });

  // Back from outside the right edge: new cells there, the hole's corner put back, and existing cells left as they are.
  await shiftDrag(page, [at(grid, 5.5, 1.5), at(grid, 3.5, 0.5)]);
  expect(shape((await saved(page, info, "merged")).layout)).toEqual({
    added: sorted([...block, "5,0", "5,1"]),
    removed: sorted(middle.filter((key) => key !== "3,1")),
    gap: 0,
  });

  await press(page, "Undo");
  expect((await saved(page, info, "undone")).layout).toEqual(hollow.layout);
});

test("both drawings share the shape: fills reach negative cells, pass over holes, and undo with it", async ({ page }, info) => {
  const grid = await setup(page);
  await copyStartToEnd(page);
  await chooseShapeTool(page, "Grid");
  await drag(page, [at(grid, -0.5, 1.5), at(grid, -0.5, 2.5)]);
  await click(page, grid, 2.5, 2.5);

  // On End, where the shape was drawn, one drag runs from an added cell across the hole.
  await chooseTool(page, "Fill");
  await drag(page, [at(grid, -0.5, 2.5), at(grid, 4.5, 2.5)]);

  // Start has the same shape: the hole takes no fill and the added cell does.
  await showSide(page, "Start");
  await click(page, grid, 2.5, 2.5);
  await click(page, grid, -0.5, 1.5);
  await expect(layer(page, "fill")).toHaveCount(1);
  const filled = (await fillRect(page, "-1,1").boundingBox())!;
  const expected = at(grid, -0.5, 1.5);
  expect(Math.abs(centre(filled).x - expected.x)).toBeLessThan(2);
  expect(Math.abs(centre(filled).y - expected.y)).toBeLessThan(2);

  const design = await saved(page, info, "filled");
  expect(shape(design.layout)).toEqual({ added: ["-1,1", "-1,2"], removed: ["2,2"], gap: 0 });
  expect(keys(design.start.fills)).toEqual(["-1,1"]);
  expect(keys(design.end!.fills)).toEqual(sorted(["-1,2", "0,2", "1,2", "3,2", "4,2"]));

  // Start's fill, End's fill, the hole, then the added cells. The click in the hole was never a step.
  for (let step = 0; step < 4; step++) await press(page, "Undo");
  const undone = await saved(page, info, "undone");
  expect(undone.layout).toEqual({ added: [], removed: [], gap: 0 });
  expect(undone.start.fills).toEqual({});
  expect(undone.end?.fills).toEqual({});

  for (let step = 0; step < 4; step++) await press(page, "Redo");
  expect(await saved(page, info, "redone")).toEqual(design);
});

test("removing drawn-on cells asks first, whichever drawing holds the artwork, and keeps labels", async ({ page }, info) => {
  let grid = await newSheet(page);
  await chooseTool(page, "Fill");
  await click(page, grid, 1.5, 1.5);
  await chooseTool(page, "Text");
  await placeLabel(page, grid, 1.5, 1.5, "S");

  await showSide(page, "End");
  await press(page, "Start blank");
  grid = await waitForStableGrid(page, COLS, ROWS);
  await chooseTool(page, "Text");
  await placeLabel(page, grid, 3.5, 3.5, "E");
  await chooseShapeTool(page, "Region");
  await drag(page, [at(grid, 3.5, 2.5), at(grid, 3.5, 4.5)]);
  await chooseShapeTool(page, "Diagonal");
  await click(page, grid, 3.5, 3.5);
  const before = await saved(page, info, "before");
  expect(keys(before.start.fills)).toEqual(["1,1"]);
  expect(regionCells(before.end!)).toEqual([["3,2", "3,3", "3,4"]]);
  expect(keys(before.end!.diagonals)).toEqual(["3,3"]);

  // From Start, a drag over three cells of which only 3,3 holds anything, and only on End.
  await showSide(page, "Start");
  grid = await waitForStableGrid(page, COLS, ROWS);
  await chooseShapeTool(page, "Grid");
  const acrossEnd = () => drag(page, [at(grid, 2.5, 3.5), at(grid, 4.5, 3.5)]);
  await declining(page, acrossEnd);
  expect(await saved(page, info, "declined-end")).toEqual(before);

  await accepting(page, acrossEnd);
  const trimmed = await saved(page, info, "trimmed-end");
  expect(shape(trimmed.layout)).toEqual({ added: [], removed: ["2,3", "3,3", "4,3"], gap: 0 });
  expect(regionCells(trimmed.end!)).toEqual([["3,2", "3,4"]]);
  expect(trimmed.end!.diagonals).toEqual({});
  expect(trimmed.end!.labels).toEqual(before.end!.labels);
  expect(trimmed.start).toEqual(before.start);

  // From End, a cell filled only on Start.
  await showSide(page, "End");
  grid = await waitForStableGrid(page, COLS, ROWS);
  await expect(labelGroup(page, "E")).toBeVisible();
  const onStart = () => click(page, grid, 1.5, 1.5);
  await declining(page, onStart);
  expect(await saved(page, info, "declined-start")).toEqual(trimmed);

  await accepting(page, onStart);
  const both = await saved(page, info, "trimmed-both");
  expect(shape(both.layout).removed).toEqual(["1,1", "2,3", "3,3", "4,3"]);
  expect(both.start.fills).toEqual({});
  expect(both.start.labels).toEqual(before.start.labels);
  expect(both.end).toEqual(trimmed.end);

  // A cell that is empty on both drawings needs no question, even with artwork elsewhere.
  await unprompted(page, () => click(page, grid, 0.5, 4.5));
  expect((await saved(page, info, "empty-cell")).layout.removed).toContain("0,4");

  // Undo brings the cells and their artwork back together.
  for (let step = 0; step < 3; step++) await press(page, "Undo");
  expect(await saved(page, info, "undone")).toEqual(before);
});

test("Gap spaces the cells of both drawings without moving them or changing what is in them", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseShapeTool(page, "Grid");
  await click(page, grid, -0.5, 1.5);
  await chooseTool(page, "Fill");
  for (const [x, y] of [[1.5, 1.5], [2.5, 1.5], [1.5, 2.5]] as const) await click(page, grid, x, y);
  await copyStartToEnd(page);
  await expectSpacing(page, grid, 0);
  const tight = await saved(page, info, "tight");

  const gap = page.locator("#gap");
  await expect(gap).toHaveAttribute("min", "0");
  await expect(gap).toHaveAttribute("max", "0.5");
  await expect(gap).toHaveValue("0");
  await gap.fill("0.25");
  await expectSpacing(page, grid, 0.25);
  await showSide(page, "Start");
  await expectSpacing(page, grid, 0.25);
  expect(await waitForStableGrid(page, COLS, ROWS)).toEqual(grid);
  expect(await saved(page, info, "spaced")).toEqual({ ...tight, layout: { ...tight.layout, gap: 0.25 } });

  await press(page, "Undo");
  await expectSpacing(page, grid, 0);
  expect(await saved(page, info, "undone")).toEqual(tight);
  await press(page, "Redo");
  await expectSpacing(page, grid, 0.25);

  // Cells still fill where they are drawn, on either side of the origin. Redo may have switched drawings.
  await showSide(page, "Start");
  await click(page, grid, 3.5, 1.5);
  await click(page, grid, -0.5, 1.5);
  expect(keys((await saved(page, info, "filled")).start.fills)).toEqual(sorted(["-1,1", "1,1", "1,2", "2,1", "3,1"]));

  await gap.fill("0.5");
  await expectSpacing(page, grid, 0.5);
  expect((await saved(page, info, "widest")).layout.gap).toBe(0.5);
});

test("Home returns to the starting view of the core, and Fit takes in cells added far outside it", async ({ page }) => {
  const initial = await newSheet(page);
  const zoom = page.locator("output[aria-label='Zoom level']");
  const initialZoom = await zoom.innerText();

  let grid = await zoomOutTo(page, 4);
  await chooseShapeTool(page, "Grid");
  await click(page, grid, -3.5, -2.5);
  await click(page, grid, 8.5, 7.5);
  await chooseTool(page, "Hand");
  const middle = at(grid, COLS / 2, ROWS / 2);
  await drag(page, [middle, { x: middle.x + 170, y: middle.y - 90 }]);
  expect(Math.abs((await waitForStableGrid(page, COLS, ROWS)).left - grid.left)).toBeGreaterThan(100);

  await press(page, "Home");
  await expect(zoom).toHaveText(initialZoom);
  grid = await waitForStableGrid(page, COLS, ROWS);
  for (const side of ["left", "top", "cellW", "cellH"] as const) {
    expect(Math.abs(grid[side] - initial[side]), `${side} after Home`).toBeLessThan(1.5);
  }

  // The outer corners of the two added cells.
  const corners = () => [at(grid, -4, -3), at(grid, 9, 8)];
  for (let step = 0; step < 4; step++) await press(page, "Zoom in");
  grid = await waitForStableGrid(page, COLS, ROWS);
  expect(await onCanvas(page, corners()), "zoomed past the added cells").toBe(false);
  await press(page, "Fit");
  grid = await waitForStableGrid(page, COLS, ROWS);
  expect(await onCanvas(page, corners()), "added cells in view after Fit").toBe(true);
});

// ---- Regions, diagonals and corner text ------------------------------------------------------------------------

test("Region drags create and select a group, extend it, subtract with Shift, and Delete region removes it", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseShapeTool(page, "Region");
  const remove = page.getByRole("button", { name: "Delete region", exact: true });

  await drag(page, [at(grid, 0.5, 0.5), at(grid, 2.5, 0.5), at(grid, 2.5, 1.5)]);
  await expect(remove).toBeVisible();
  await expect(layer(page, "region")).toHaveCount(1);
  const created = await saved(page, info, "created");
  expect(regionCells(created.start)).toEqual([["0,0", "1,0", "2,0", "2,1"]]);
  expect(created.start.regions[0]!.color).toMatch(/^#[0-9a-f]{6}$/);

  // Starting on a member adds to that group.
  await drag(page, [at(grid, 2.5, 1.5), at(grid, 2.5, 3.5)]);
  const extended = await saved(page, info, "extended");
  expect(regionCells(extended.start)).toEqual([["0,0", "1,0", "2,0", "2,1", "2,2", "2,3"]]);

  // Starting elsewhere makes another group, and selects that one: deleting leaves the first alone.
  await drag(page, [at(grid, 4.5, 4.5), at(grid, 4.5, 3.5)]);
  await expect(layer(page, "region")).toHaveCount(2);
  const two = await saved(page, info, "two");
  expect(regionCells(two.start)).toEqual([["0,0", "1,0", "2,0", "2,1", "2,2", "2,3"], ["4,3", "4,4"]]);
  await remove.click();
  await expect(layer(page, "region")).toHaveCount(1);
  expect((await saved(page, info, "deleted")).start).toEqual(extended.start);
  await press(page, "Undo");
  expect((await saved(page, info, "restored")).start).toEqual(two.start);

  // Shift from a member takes cells out of that group only.
  await shiftDrag(page, [at(grid, 0.5, 0.5), at(grid, 1.5, 0.5)]);
  const subtracted = await saved(page, info, "subtracted");
  expect(regionCells(subtracted.start)).toEqual([["2,0", "2,1", "2,2", "2,3"], ["4,3", "4,4"]]);
  await press(page, "Undo");
  expect((await saved(page, info, "undone")).start).toEqual(two.start);
});

test("Diagonal stamps a falling line by default, Rising and Falling switch it, and holes take none", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseShapeTool(page, "Grid");
  await click(page, grid, -0.5, 0.5);
  await click(page, grid, 3.5, 3.5);

  await chooseShapeTool(page, "Diagonal");
  await click(page, grid, 1.5, 1.5);
  await press(page, "Rising");
  await click(page, grid, -0.5, 0.5);
  await click(page, grid, 3.5, 3.5);
  await press(page, "Falling");
  await click(page, grid, 2.5, 1.5);

  const { start } = await saved(page, info, "diagonals");
  const directions = Object.fromEntries(Object.entries(start.diagonals).map(([key, { direction }]) => [key, direction]));
  expect(directions).toEqual({ "1,1": "\\", "-1,0": "/", "2,1": "\\" });
  for (const { color, width } of Object.values(start.diagonals)) {
    expect(color).toMatch(/^#[0-9a-f]{6}$/);
    expect(width).toBeGreaterThan(0);
  }

  // On screen they lean the way their names say, in the middle of their cells.
  await expect(layer(page, "diagonal")).toHaveCount(3);
  await expectDiagonalAt(page, at(grid, 1.5, 1.5), "falling");
  await expectDiagonalAt(page, at(grid, -0.5, 0.5), "rising");
  await expectDiagonalAt(page, at(grid, 2.5, 1.5), "falling");

  // The same direction and colour clears a cell; the other direction takes its place.
  await click(page, grid, 2.5, 1.5);
  await expect(layer(page, "diagonal")).toHaveCount(2);
  await press(page, "Rising");
  await click(page, grid, 1.5, 1.5);
  const changed = await saved(page, info, "changed");
  expect(keys(changed.start.diagonals)).toEqual(sorted(["1,1", "-1,0"]));
  await expectDiagonalAt(page, at(grid, 1.5, 1.5), "rising");

  for (let step = 0; step < 2; step++) await press(page, "Undo");
  expect((await saved(page, info, "undone")).start).toEqual(start);
});

test("Corners places small text in the quarter of the cell that was clicked", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Text");
  await press(page, "Corners");
  // Near the cell's own corners, where the usual half-cell snap would pick a junction.
  await placeLabel(page, grid, 3.1, 3.1, "a");
  await placeLabel(page, grid, 3.9, 3.1, "b");
  await placeLabel(page, grid, 3.1, 3.9, "c");
  await placeLabel(page, grid, 3.9, 3.9, "d");
  const { start } = await saved(page, info, "corners");
  expect(start.labels.map(({ text, x, y, size }) => ({ text, x, y, size }))).toEqual([
    { text: "a", x: 3.25, y: 3.25, size: 0.25 },
    { text: "b", x: 3.75, y: 3.25, size: 0.25 },
    { text: "c", x: 3.25, y: 3.75, size: 0.25 },
    { text: "d", x: 3.75, y: 3.75, size: 0.25 },
  ]);
});

test("corner and centre text keep independent sizes and move on their own lattice", async ({ page }, info) => {
  const grid = await newSheet(page);
  await chooseTool(page, "Fill");
  await page.getByRole("radio", { name: "#232B38" }).click();
  await click(page, grid, 1.5, 1.5);
  await chooseTool(page, "Text");
  await press(page, "Corners");
  await page.getByRole("radio", { name: "#FFFFFF" }).click();
  await click(page, grid, 1.25, 1.25);
  await expect(page.getByTestId("label-editor")).toBeFocused();
  await expect(page.locator(".editor")).toHaveCSS("background-color", "rgb(23, 25, 30)");
  await page.keyboard.type("8");
  await page.keyboard.press("Enter");
  await page.locator("#size").fill("0.3");
  await placeLabel(page, grid, 1.75, 1.75, "6");
  await press(page, "Standard");
  await placeLabel(page, grid, 1.5, 1.5, "A");
  await chooseTool(page, "Select");
  await drag(page, [at(grid, 1.25, 1.25), at(grid, 1.75, 1.25)]);
  const { start } = await saved(page, info, "corner-move");
  expect(start.labels.map(({ text, x, y, size, color }) => [text, x, y, size, color])).toEqual([
    ["8", 1.75, 1.25, 0.3, "#ffffff"],
    ["6", 1.75, 1.75, 0.3, "#ffffff"],
    ["A", 1.5, 1.5, 0.55, "#ffffff"],
  ]);
});

test("a split cell keeps its fill, border, region, diagonal and two labels through spacing, End and reopening", async ({ page, browser }, info) => {
  const grid = await setup(page);
  await chooseShapeTool(page, "Grid");
  await click(page, grid, -0.5, 0.5);
  await click(page, grid, 4.5, 0.5);
  await chooseTool(page, "Fill");
  await click(page, grid, 1.5, 1.5);
  await chooseTool(page, "Border");
  await drag(page, [at(grid, 1, 1), at(grid, 2, 1)]);
  await chooseShapeTool(page, "Region");
  await drag(page, [at(grid, 1.5, 1.5), at(grid, 1.5, 2.5)]);
  await chooseShapeTool(page, "Diagonal");
  await click(page, grid, 1.5, 1.5);
  await chooseTool(page, "Text");
  await press(page, "Corners");
  await placeLabel(page, grid, 1.6, 1.4, "7");
  await placeLabel(page, grid, 1.4, 1.6, "4");
  // A quarter of a cell left of the origin, where rounding towards zero would pick the wrong one.
  await placeLabel(page, grid, -0.6, 0.4, "K");

  const drawn = await saved(page, info, "drawn");
  expect(keys(drawn.start.fills)).toEqual(["1,1"]);
  expect(keys(drawn.start.borders)).toEqual(["h,1,1"]);
  expect(regionCells(drawn.start)).toEqual([["1,1", "1,2"]]);
  expect(drawn.start.diagonals["1,1"]?.direction).toBe("\\");
  expect(drawn.start.labels).toEqual([
    expect.objectContaining({ text: "7", x: 1.75, y: 1.25, size: 0.25 }),
    expect.objectContaining({ text: "4", x: 1.25, y: 1.75, size: 0.25 }),
    expect.objectContaining({ text: "K", x: -0.75, y: 0.25, size: 0.25 }),
  ]);
  await expectSplitCell(page, grid);

  // End starts as the same drawing and then goes its own way.
  await copyStartToEnd(page);
  await chooseTool(page, "Fill");
  await click(page, grid, 3.5, 3.5);
  await page.locator("#gap").fill("0.25");
  await expectSplitCell(page, grid);
  await showSide(page, "Start");
  await expectSplitCell(page, grid);

  const path = info.outputPath("split.json");
  const design = (await save(page, path)).design as ShapedDesign;
  expect(design).toMatchObject({ format: "logic-grids-design", version: 2, cols: COLS, rows: ROWS });
  expect(shape(design.layout)).toEqual({ added: ["-1,0"], removed: ["4,0"], gap: 0.25 });
  expect(design.end!.regions).toEqual(design.start.regions);
  expect(design.end!.diagonals).toEqual(design.start.diagonals);
  expect(keys(design.end!.fills)).toEqual(["1,1", "3,3"]);

  const fresh = await freshPage(browser, VIEWPORT, new URL("./", page.url()).href);
  try {
    const other = fresh.page;
    await openDesigner(other);
    await open(other, path);
    await expect(notice(other)).toContainText("Opened");
    await expect(stage(other)).toHaveAccessibleName("Start drawing");
    await expect(labelGroup(other, "K")).toBeVisible();
    await expect(fillRect(other, "3,3")).toHaveCount(0);
    const reopened = await waitForStableGrid(other, COLS, ROWS);
    await expectSplitCell(other, reopened);
    await showSide(other, "End");
    await expect(fillRect(other, "3,3")).toBeVisible();
    await expectSplitCell(other, reopened);
    await expect(other.locator("#gap")).toHaveValue("0.25");
    expect(await saved(other, info, "again")).toEqual(design);
  } finally {
    await fresh.context.close();
  }
});

/** Expects every layer of cell 1,1 on screen, with "7" above the falling line and "4" below it, whatever the gap. */
async function expectSplitCell(page: Page, grid: Grid): Promise<void> {
  await expect(fillRect(page, "1,1")).toBeVisible();
  for (const name of ["border", "region", "diagonal"]) await expect(layer(page, name)).toHaveCount(1);
  await expectDiagonalAt(page, at(grid, 1.5, 1.5), "falling");
  const cell = await cellBox(page, "1,1");
  for (const [text, x, y] of [["7", 1.75, 1.25], ["4", 1.25, 1.75]] as const) {
    // The hit box is centred on the label's position, whatever the glyph's own shape.
    const label = centre((await labelGroup(page, text).locator("rect.hit").boundingBox())!);
    const place = at(grid, x, y);
    expect(Math.abs(label.x - place.x), `"${text}" across`).toBeLessThan(1.5);
    expect(Math.abs(label.y - place.y), `"${text}" down`).toBeLessThan(1.5);
    expect(label.x > cell.x && label.x < cell.x + cell.width, `"${text}" inside the cell`).toBe(true);
    expect(label.y > cell.y && label.y < cell.y + cell.height, `"${text}" inside the cell`).toBe(true);
  }
}
