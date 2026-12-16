import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  at,
  chooseTool,
  drag,
  newDesign,
  notice,
  onCanvas,
  open,
  openDesigner,
  save,
  stage,
  waitForStableGrid,
  type Grid,
  type Point,
  type SavedDrawing,
} from "./helpers";

const COLS = 6;
const ROWS = 4;
/** The ink every Border mode except Line starts on, as files store it. */
const INK = "#232b38";
const RED = "#C2412D";

test.use({ viewport: { width: 1440, height: 900 } });

type Vertex = readonly [x: number, y: number];
type Drawing = SavedDrawing & { borders: Record<string, { notch?: "positive" | "negative" }> };

// ---- Controls --------------------------------------------------------------------------------------------------

const inspector = (page: Page): Locator => page.getByRole("complementary", { name: "Inspector" });
const control = (page: Page, name: string): Locator => inspector(page).getByRole("button", { name, exact: true });
const undoButton = (page: Page): Locator => page.getByRole("button", { name: "Undo", exact: true });
const undo = (page: Page) => undoButton(page).click();
const redo = (page: Page) => page.getByRole("button", { name: "Redo", exact: true }).click();

async function setup(page: Page): Promise<Grid> {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  return waitForStableGrid(page, COLS, ROWS);
}

async function chooseMode(page: Page, mode: "Edges" | "Split" | "Notch"): Promise<void> {
  await chooseTool(page, "Border");
  await control(page, mode).click();
  await expect(control(page, mode)).toHaveAttribute("aria-pressed", "true");
}

// ---- Pointer ---------------------------------------------------------------------------------------------------

const points = (grid: Grid, path: readonly Vertex[]): Point[] => path.map(([x, y]) => at(grid, x, y));
const trace = (page: Page, grid: Grid, path: readonly Vertex[]) => drag(page, points(grid, path));

async function shiftTrace(page: Page, grid: Grid, path: readonly Vertex[]): Promise<void> {
  await page.keyboard.down("Shift");
  await trace(page, grid, path);
  await page.keyboard.up("Shift");
}

async function click(page: Page, grid: Grid, x: number, y: number): Promise<void> {
  const point = at(grid, x, y);
  await page.mouse.click(point.x, point.y);
}

async function hoverAt(page: Page, grid: Grid, x: number, y: number): Promise<void> {
  const point = at(grid, x, y);
  await page.mouse.move(point.x, point.y, { steps: 4 });
}

/** Takes the pointer off the canvas, so that no preview covers or stands in for a mark. */
const leaveCanvas = (page: Page) =>
  page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name: /^Border \(/ }).hover();

// ---- Marks -----------------------------------------------------------------------------------------------------

/** Every edge and split on the canvas, including those of a stroke in progress. */
const marks = (page: Page): Locator => stage(page).locator("[data-layer='border'], [data-layer='diagonal']");
const notches = (page: Page): Locator => stage(page).locator("[data-layer='border'][data-notch]");
const preview = (page: Page): Locator => stage(page).locator("[data-hover='notch']");

async function saved(page: Page, info: TestInfo, name: string): Promise<Drawing> {
  return (await save(page, info.outputPath(`${name}.json`))).design.start as Drawing;
}

const keys = (record: Record<string, unknown>): string[] => Object.keys(record).sort();
const splitsOf = (drawing: Drawing): Record<string, string> =>
  Object.fromEntries(Object.entries(drawing.diagonals).map(([key, { direction }]) => [key, direction]));
const notchesOf = (drawing: Drawing): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(drawing.borders).map(([key, { notch }]) => [key, notch]));

// ---- Edges and Shift -------------------------------------------------------------------------------------------

/** Two falling splits, two edges and a rising split. */
const MIXED: readonly Vertex[] = [[0, 0], [2, 2], [4, 2], [3, 3]];

test("Border opens on Edges, where hovering and clicking do nothing with or without Shift", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Border");
  await expect(control(page, "Edges")).toHaveAttribute("aria-pressed", "true");

  for (const shift of [false, true]) {
    if (shift) await page.keyboard.down("Shift");
    // An edge, a lattice point and the middle of a cell.
    for (const [x, y] of [[2.5, 1], [3, 2], [1.5, 1.5]] as const) {
      await hoverAt(page, grid, x, y);
      // Let any hover render before checking that none did.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await expect(stage(page).locator("[data-hover]")).toHaveCount(0);
      await click(page, grid, x, y);
    }
    if (shift) await page.keyboard.up("Shift");
  }

  await expect(undoButton(page)).toBeDisabled();
  const { borders, diagonals } = await saved(page, info, "untouched");
  expect({ borders, diagonals }).toEqual({ borders: {}, diagonals: {} });
});

test("one Shift trace in Edges mixes splits that lean either way with plain edges, as a single undo step", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Edges");
  await shiftTrace(page, grid, MIXED);

  const drawn = await saved(page, info, "drawn");
  expect(splitsOf(drawn)).toEqual({ "0,0": "\\", "1,1": "\\", "3,2": "/" });
  expect(keys(drawn.borders)).toEqual(["h,2,2", "h,3,2"]);
  for (const { color } of [...Object.values(drawn.diagonals), ...Object.values(drawn.borders)]) expect(color).toBe(INK);
  await expect(marks(page)).toHaveCount(5);

  await undo(page);
  await expect(marks(page)).toHaveCount(0);
  await expect(undoButton(page)).toBeDisabled();
  await redo(page);
  expect(await saved(page, info, "redone")).toEqual(drawn);

  // Starting on a split of the same ink erases the whole way, splits and edges alike.
  await shiftTrace(page, grid, MIXED);
  await expect(marks(page)).toHaveCount(0);
  await undo(page);
  expect(await saved(page, info, "restored")).toEqual(drawn);
});

test("Shift can be pressed and released midway through a single border stroke", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Edges");
  await hoverAt(page, grid, 0, 0);
  await page.mouse.down();
  await hoverAt(page, grid, 1, 0);
  await page.keyboard.down("Shift");
  await hoverAt(page, grid, 3, 2);
  await expect(stage(page).locator("[data-layer='diagonal']")).toHaveCount(2);
  await page.keyboard.up("Shift");
  await hoverAt(page, grid, 3, 3);
  await page.mouse.up();

  const drawing = await saved(page, info, "mid-stroke");
  expect(splitsOf(drawing)).toEqual({ "1,0": "\\", "2,1": "\\" });
  expect(keys(drawing.borders)).toEqual(["h,0,0", "v,3,2"]);
  await undo(page);
  await expect(marks(page)).toHaveCount(0);
  await expect(undoButton(page)).toBeDisabled();
});

test("backing up a Shift trace takes off splits and edges in turn", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Edges");

  // Back over the rising split and one edge.
  await shiftTrace(page, grid, [...MIXED, [4, 2], [3, 2]]);
  const edge = await saved(page, info, "to-an-edge");
  expect(splitsOf(edge)).toEqual({ "0,0": "\\", "1,1": "\\" });
  expect(keys(edge.borders)).toEqual(["h,2,2"]);
  await undo(page);

  // Back over everything but the first split.
  await shiftTrace(page, grid, [...MIXED, [4, 2], [2, 2], [1, 1]]);
  const split = await saved(page, info, "to-a-split");
  expect(splitsOf(split)).toEqual({ "0,0": "\\" });
  expect(split.borders).toEqual({});
});

test("the same drag without Shift traces only plain edges, even after a Shift trace", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Edges");
  await shiftTrace(page, grid, [[4, 2], [3, 3]]);
  await undo(page);

  // Crossing a cell corner to corner takes two of its sides. Which two is not at stake here.
  await trace(page, grid, [[0, 0], [2, 2]]);
  const across = await saved(page, info, "across");
  expect(across.diagonals).toEqual({});
  expect(keys(across.borders)).toHaveLength(4);
  await undo(page);

  await trace(page, grid, [[1, 1], [3, 1], [3, 3]]);
  const turned = await saved(page, info, "turned");
  expect(turned.diagonals).toEqual({});
  expect(keys(turned.borders)).toEqual(["h,1,1", "h,2,1", "v,3,1", "v,3,2"]);
  expect(Object.values(notchesOf(turned))).toEqual([undefined, undefined, undefined, undefined]);
});

// ---- Split -----------------------------------------------------------------------------------------------------

for (const [slope, stamped] of [["Falling", "\\"], ["Rising", "/"]] as const) {
  test(`a Split drag from a lattice point follows the pointer while a click stamps the ${slope} preset`, async ({ page }, info) => {
    const grid = await setup(page);
    await chooseMode(page, "Split");
    await control(page, slope).click();

    await trace(page, grid, [[1, 1], [3, 3], [5, 1]]);
    const zigzag = await saved(page, info, "zigzag");
    expect(splitsOf(zigzag)).toEqual({ "1,1": "\\", "2,2": "\\", "3,2": "/", "4,1": "/" });
    expect(zigzag.borders).toEqual({});
    await undo(page);
    await expect(marks(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
    await redo(page);
    expect(await saved(page, info, "redone")).toEqual(zigzag);

    // The trace left the preset alone.
    await expect(control(page, slope)).toHaveAttribute("aria-pressed", "true");
    await click(page, grid, 0.5, 3.5);
    expect(splitsOf(await saved(page, info, "stamped"))).toEqual({ ...splitsOf(zigzag), "0,3": stamped });
    await undo(page);

    // Starting on an identical split erases, whichever way the preset leans.
    await trace(page, grid, [[1, 1], [3, 3]]);
    expect(splitsOf(await saved(page, info, "erased"))).toEqual({ "3,2": "/", "4,1": "/" });
  });
}

test("a click near a corner still stamps a Split and a small wobble still stamps a Notch", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Split");
  await click(page, grid, 2.12, 1.15);
  await chooseMode(page, "Notch");
  await trace(page, grid, [[1.13, 1], [1.21, 1.02]]);
  const drawing = await saved(page, info, "near-corners");
  expect(splitsOf(drawing)).toEqual({ "2,1": "\\" });
  expect(notchesOf(drawing)).toEqual({ "h,1,1": "positive" });
});

test("an offset diagonal still splits, and a short wobble or a straight sweep uses the previewed preset", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Edges");
  await shiftTrace(page, grid, [[1.2, 0.8], [4.2, 3.8]]);
  const shifted = await saved(page, info, "offset");
  expect(splitsOf(shifted)).toEqual({ "1,1": "\\", "2,2": "\\", "3,3": "\\" });
  expect(shifted.borders).toEqual({});
  await undo(page);
  await chooseMode(page, "Split");
  await control(page, "Rising").click();
  await trace(page, grid, [[1.2, 0.8], [4.2, 3.8]]);
  expect(await saved(page, info, "offset-split")).toMatchObject({ diagonals: {
    "1,1": { direction: "\\" }, "2,2": { direction: "\\" }, "3,3": { direction: "\\" },
  } });
  await undo(page);
  await trace(page, grid, [[1.2, 1.2], [1.32, 1.25]]);
  await trace(page, grid, [[1.25, 2.25], [4.25, 2.25]]);
  expect(splitsOf(await saved(page, info, "presets"))).toEqual({
    "1,1": "/", "1,2": "/", "2,2": "/", "3,2": "/", "4,2": "/",
  });
});

test("backing up a Split trace takes off the splits it goes back over", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Split");
  await trace(page, grid, [[1, 1], [3, 3], [5, 1], [3, 3], [2, 2]]);
  expect(splitsOf(await saved(page, info, "reversed"))).toEqual({ "1,1": "\\" });
  await undo(page);
  await expect(marks(page)).toHaveCount(0);
});

// ---- Notch -----------------------------------------------------------------------------------------------------

test("Notch previews the edge aimed at and whether a click would erase it, without marking anything", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Notch");

  for (const [x, y, key] of [
    [1.92, 1.5, "v,2,1"],
    [2.08, 1.5, "v,2,1"],
    [3.5, 1.93, "h,3,2"],
    [3.5, 2.07, "h,3,2"],
  ] as const) {
    await hoverAt(page, grid, x, y);
    await expect(preview(page)).toHaveCount(1);
    await expect(preview(page)).toHaveAttribute("data-key", key);
    await expect(preview(page)).toHaveAttribute("data-erase", "false");
  }
  // The middle of a cell is not near any edge.
  await hoverAt(page, grid, 2.5, 1.5);
  await expect(preview(page)).toHaveCount(0);
  await expect(undoButton(page)).toBeDisabled();

  // Show the ink at full strength on release. Returning to the edge offers to erase.
  await click(page, grid, 2, 1.5);
  await expect(preview(page)).toHaveCount(0);
  await hoverAt(page, grid, 2.5, 1.5);
  await hoverAt(page, grid, 2, 1.5);
  await expect(preview(page)).toHaveAttribute("data-key", "v,2,1");
  await expect(preview(page)).toHaveAttribute("data-erase", "true");
  await leaveCanvas(page);
  await expect(preview(page)).toHaveCount(0);
  await expect(notches(page)).toHaveCount(1);
  expect(notchesOf(await saved(page, info, "clicked"))).toEqual({ "v,2,1": "positive" });

  // Another direction or another colour would replace the notch instead.
  await control(page, "Left / up").click();
  await hoverAt(page, grid, 2, 1.5);
  await expect(preview(page)).toHaveAttribute("data-erase", "false");
  await control(page, "Right / down").click();
  await inspector(page).getByRole("radio", { name: RED, exact: true }).click();
  await hoverAt(page, grid, 2, 1.5);
  await expect(preview(page)).toHaveAttribute("data-erase", "false");
});

test("sweeping between notch previews includes both ends, along and across the grid", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Notch");
  await hoverAt(page, grid, 1, 1.5);
  await page.mouse.down();
  await hoverAt(page, grid, 5, 1.5);
  await expect(notches(page)).toHaveCount(5);
  await hoverAt(page, grid, 3, 1.5);
  await expect(notches(page)).toHaveCount(3);
  await page.mouse.up();
  const first = await saved(page, info, "parallel");
  expect(keys(first.borders)).toEqual(["v,1,1", "v,2,1", "v,3,1"]);
  await trace(page, grid, [[1.5, 3], [4.5, 3]]);
  const both = await saved(page, info, "along");
  expect(keys(both.borders)).toEqual(["h,1,3", "h,2,3", "h,3,3", "h,4,3", ...keys(first.borders)]);
  await undo(page);
  expect(await saved(page, info, "remaining")).toEqual(first);
  await trace(page, grid, [[3, 1.5], [1, 1.5]]);
  await expect(notches(page)).toHaveCount(0);
  // Starting between targets also follows the first edge crossed, without drawing a staircase along the row.
  await trace(page, grid, [[0.5, 2.5], [3.5, 2.5]]);
  expect(keys((await saved(page, info, "across")).borders)).toEqual(["v,1,2", "v,2,2", "v,3,2"]);
});

test("a Notch trace follows edges round a turn, undoes as one step and reopens from its file", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Notch");
  await trace(page, grid, [[1, 1], [3, 1], [3, 3]]);
  await leaveCanvas(page);
  await expect(notches(page)).toHaveCount(4);

  const path = info.outputPath("traced.json");
  const { design } = await save(page, path);
  const traced = design.start as Drawing;
  const style = expect.objectContaining({ color: INK, notch: "positive" });
  expect(traced.borders).toEqual({ "h,1,1": style, "h,2,1": style, "v,3,1": style, "v,3,2": style });
  expect(traced.diagonals).toEqual({});

  await undo(page);
  await expect(marks(page)).toHaveCount(0);
  await expect(undoButton(page)).toBeDisabled();
  await redo(page);
  expect(await saved(page, info, "redone")).toEqual(traced);

  await page.reload();
  await open(page, path);
  await expect(notice(page)).toContainText("Opened");
  await expect(notches(page)).toHaveCount(4);
  expect((await save(page, info.outputPath("again.json"))).design).toEqual(design);
});

test("backing up a Notch trace round its turn takes off the notches it goes back over", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Notch");
  await trace(page, grid, [[1, 1], [3, 1], [3, 3], [3, 1], [2, 1]]);
  expect(notchesOf(await saved(page, info, "reversed"))).toEqual({ "h,1,1": "positive" });
  await undo(page);
  await leaveCanvas(page);
  await expect(notches(page)).toHaveCount(0);
});

test("a Notch trace erases when it starts on an identical notch and replaces any other", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseMode(page, "Notch");
  // Two notches with a gap between them, and one off the path.
  for (const [x, y] of [[1.5, 1], [3.5, 1], [1.5, 3]] as const) await click(page, grid, x, y);
  const before = await saved(page, info, "before");
  expect(notchesOf(before)).toEqual({ "h,1,1": "positive", "h,3,1": "positive", "h,1,3": "positive" });

  // Pressed on the notch itself rather than at the end of its edge.
  await trace(page, grid, [[1.5, 1], [4, 1]]);
  expect(notchesOf(await saved(page, info, "erased"))).toEqual({ "h,1,3": "positive" });
  await undo(page);
  expect(await saved(page, info, "restored")).toEqual(before);

  await control(page, "Left / up").click();
  await trace(page, grid, [[1, 1], [4, 1]]);
  const turned = { "h,1,1": "negative", "h,2,1": "negative", "h,3,1": "negative", "h,1,3": "positive" };
  expect(notchesOf(await saved(page, info, "replaced"))).toEqual(turned);
  await undo(page);
  expect(await saved(page, info, "undone")).toEqual(before);
});

/** Counts, for each box, the pixels on screen that differ from the one at `paper`. Boxes include both corners. */
async function inkIn(page: Page, paper: Point, boxes: { from: Point; to: Point }[]): Promise<number[]> {
  const png = (await page.screenshot({ scale: "css" })).toString("base64");
  return page.evaluate(
    async ({ png, paper, boxes }) => {
      const img = new Image();
      img.src = "data:image/png;base64," + png;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const blank = ctx.getImageData(Math.floor(paper.x), Math.floor(paper.y), 1, 1).data;
      return boxes.map(({ from, to }) => {
        const [x, y] = [Math.floor(from.x), Math.floor(from.y)];
        const { data } = ctx.getImageData(x, y, Math.floor(to.x) - x + 1, Math.floor(to.y) - y + 1);
        let n = 0;
        for (let i = 0; i < data.length; i += 4) {
          if ([0, 1, 2].some((channel) => Math.abs(data[i + channel]! - blank[channel]!) > 8)) n++;
        }
        return n;
      });
    },
    { png, paper, boxes },
  );
}

test("no grid line shows through the middle of a notch, on either axis and at any zoom", async ({ page }) => {
  let grid = await setup(page);
  // The four edges that meet in the middle of the grid, which stay in view however far the page zooms in.
  const right = [{ x: 3, y: 1.5, across: "x" }, { x: 2.5, y: 2, across: "y" }] as const;
  const left = [{ x: 3, y: 2.5, across: "x" }, { x: 3.5, y: 2, across: "y" }] as const;
  const edges = [...right, ...left];

  /** Ink on the grid line itself at each edge's midpoint, and in the wider area that holds the chevron. */
  const measure = async () => {
    await leaveCanvas(page);
    const box = (edge: (typeof edges)[number], along: number, across: number) => {
      const { x, y } = at(grid, edge.x, edge.y);
      const [dx, dy] = edge.across === "x" ? [across, along] : [along, across];
      return { from: { x: x - dx, y: y - dy }, to: { x: x + dx, y: y + dy } };
    };
    const line = edges.map((edge) => box(edge, grid.cellW * 0.03, 2));
    const area = edges.map((edge) => box(edge, grid.cellW * 0.15, grid.cellW * 0.25));
    expect(await onCanvas(page, area.flatMap(({ from, to }) => [from, to]))).toBe(true);
    const ink = await inkIn(page, at(grid, 2.2, 1.2), [...line, ...area]);
    return { line: ink.slice(0, edges.length), area: ink.slice(edges.length) };
  };

  // The same pixels do show the grid line before the notches replace it.
  for (const ink of (await measure()).line) expect(ink).toBeGreaterThan(0);

  await chooseMode(page, "Notch");
  for (const { x, y } of right) await click(page, grid, x, y);
  await control(page, "Left / up").click();
  for (const { x, y } of left) await click(page, grid, x, y);
  await leaveCanvas(page);
  await expect(notches(page)).toHaveCount(edges.length);

  const check = async (zoom: string) => {
    const { line, area } = await measure();
    expect(line, `grid line under the notches ${zoom}`).toEqual(edges.map(() => 0));
    for (const ink of area) expect(ink, `chevron drawn ${zoom}`).toBeGreaterThan(0);
  };
  await check("when fitted");
  await chooseTool(page, "Grid");
  await check("with alignment guides");
  await chooseMode(page, "Notch");
  // Out to about half the fitted size, then in to about half as large again.
  for (const [button, presses] of [["Zoom out", 3], ["Zoom in", 5]] as const) {
    for (let press = 1; press <= presses; press++) {
      const { cellW } = grid;
      await page.getByRole("button", { name: button, exact: true }).click();
      grid = await waitForStableGrid(page, COLS, ROWS);
      expect(grid.cellW).not.toBeCloseTo(cellW, 1);
      await check(`after ${button} ×${press}`);
    }
  }
});

// ---- Escape ----------------------------------------------------------------------------------------------------

for (const { mode, shift, path, drawn } of [
  { mode: "Edges", shift: true, path: [[0, 0], [2, 2], [4, 2]], drawn: 4 },
  { mode: "Split", shift: false, path: [[1, 1], [3, 3]], drawn: 2 },
  { mode: "Notch", shift: false, path: [[1, 1], [3, 1], [3, 3]], drawn: 4 },
] as const) {
  test(`Escape drops a ${shift ? "Shift trace in " : ""}${mode}${shift ? "" : " trace"} and adds no undo step`, async ({ page }, info) => {
    const grid = await setup(page);
    // An edge the cancelled stroke must leave alone, and whose undo step must stay the newest.
    await chooseMode(page, "Edges");
    await trace(page, grid, [[5, 4], [6, 4]]);
    const before = await saved(page, info, "before");
    expect(keys(before.borders)).toEqual(["h,5,4"]);

    await chooseMode(page, mode);
    const [first, ...rest] = points(grid, path);
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.move(first!.x, first!.y);
    await page.mouse.down();
    for (const { x, y } of rest) await page.mouse.move(x, y, { steps: 8 });
    await expect(marks(page)).toHaveCount(1 + drawn);
    // Chrome keeps Shift+Escape for its own task manager, so a person lets go of Shift first.
    if (shift) await page.keyboard.up("Shift");
    await page.keyboard.press("Escape");
    await hoverAt(page, grid, 5, 2);
    await page.mouse.up();

    await leaveCanvas(page);
    await expect(marks(page)).toHaveCount(1);
    expect(await saved(page, info, "cancelled")).toEqual(before);
    await undo(page);
    await expect(marks(page)).toHaveCount(0);
    await expect(undoButton(page)).toBeDisabled();
  });
}
