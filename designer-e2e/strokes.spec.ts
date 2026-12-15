import { expect, test, type Page } from "@playwright/test";
import {
  at,
  chooseTool,
  drag,
  newDesign,
  open,
  openDesigner,
  save,
  stage,
  waitForStableGrid,
  type Grid,
} from "./helpers";

const COLS = 7;
const ROWS = 5;
/** Swatches as the palette names them; files store them in lower case. Fill and Border start on BLUE and INK. */
const BLUE = "#CFE2F6";
const SAND = "#FBE3B9";
const INK = "#232B38";
const RED = "#C2412D";
const stored = (colour: string) => colour.toLowerCase();

test.use({ viewport: { width: 1600, height: 1000 } });

async function setup(page: Page): Promise<Grid> {
  await openDesigner(page);
  await newDesign(page, COLS, ROWS);
  return waitForStableGrid(page, COLS, ROWS);
}

const keys = (record: Record<string, unknown>) => Object.keys(record).sort();

async function chooseColour(page: Page, name: string): Promise<void> {
  const swatch = page.getByRole("radiogroup", { name: "Colour" }).getByRole("radio", { name });
  await swatch.click();
  await expect(swatch).toHaveAttribute("aria-checked", "true");
}

/** Moves the Border width slider to its thinnest or thickest end. */
async function chooseWidth(page: Page, end: "thinnest" | "thickest"): Promise<void> {
  const slider = page.locator("#weight");
  await slider.press(end === "thinnest" ? "Home" : "End");
  await expect(slider).toHaveValue(end === "thinnest" ? "0.025" : "0.25");
}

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
  await chooseColour(page, SAND);
  await drag(page, [at(grid, 0.5, 1.5), at(grid, 4.5, 1.5), at(grid, 2.5, 1.5)]);
  const after = await save(page, info.outputPath("after.json"));
  expect(keys(after.design.start.fills)).toEqual(["0,1", "1,1", "2,1"]);
  expect(after.design.start.fills["2,1"]).toBe(stored(SAND));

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

test("a fill click clears a cell of the active colour, recolours any other, and is one undo step", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Fill");
  const cell = at(grid, 3.5, 2.5);

  await page.mouse.click(cell.x, cell.y);
  expect((await save(page, info.outputPath("filled.json"))).design.start.fills).toEqual({ "3,2": stored(BLUE) });
  await page.mouse.click(cell.x, cell.y);
  expect((await save(page, info.outputPath("cleared.json"))).design.start.fills).toEqual({});

  // Under another active colour the first click recolours the cell, and only the second clears it.
  await page.mouse.click(cell.x, cell.y);
  await chooseColour(page, SAND);
  await page.mouse.click(cell.x, cell.y);
  expect((await save(page, info.outputPath("recoloured.json"))).design.start.fills).toEqual({ "3,2": stored(SAND) });
  await page.mouse.click(cell.x, cell.y);
  expect((await save(page, info.outputPath("cleared-other.json"))).design.start.fills).toEqual({});

  const undo = page.getByRole("button", { name: "Undo" });
  await undo.click();
  expect((await save(page, info.outputPath("undone-clear.json"))).design.start.fills).toEqual({ "3,2": stored(SAND) });
  await undo.click();
  expect((await save(page, info.outputPath("undone.json"))).design.start.fills).toEqual({ "3,2": stored(BLUE) });
});

test("a fill drag from an empty cell paints over fills, and backtracking restores their old colours", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Fill");
  const old = at(grid, 2.5, 1.5);
  await page.mouse.click(old.x, old.y);
  const before = await save(page, info.outputPath("before.json"));
  const oldColor = before.design.start.fills["2,1"];

  await chooseColour(page, SAND);
  // Right across five cells, then back to the second, beyond the earlier fill.
  await drag(page, [at(grid, 0.5, 1.5), at(grid, 4.5, 1.5), at(grid, 1.5, 1.5)]);
  const after = await save(page, info.outputPath("after.json"));
  expect(after.design.start.fills).toEqual({ "0,1": stored(SAND), "1,1": stored(SAND), "2,1": oldColor });

  await page.getByRole("button", { name: "Undo" }).click();
  expect((await save(page, info.outputPath("undone.json"))).design.start.fills).toEqual(before.design.start.fills);
});

test("a fill drag from a cell of another colour paints across mixed colours and gaps, and backtracking restores them", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Fill");

  // Row 1 holds sand, blue, a gap, sand, blue, then empty cells.
  await chooseColour(page, SAND);
  for (const x of [0.5, 3.5]) {
    const point = at(grid, x, 1.5);
    await page.mouse.click(point.x, point.y);
  }
  await chooseColour(page, BLUE);
  for (const x of [1.5, 4.5]) {
    const point = at(grid, x, 1.5);
    await page.mouse.click(point.x, point.y);
  }
  const before = await save(page, info.outputPath("before.json"));
  expect(before.design.start.fills).toEqual({
    "0,1": stored(SAND),
    "1,1": stored(BLUE),
    "3,1": stored(SAND),
    "4,1": stored(BLUE),
  });

  // Blue is active and the first cell is sand, so crossing cells that are already blue must not start erasing.
  await drag(page, [at(grid, 0.5, 1.5), at(grid, 5.5, 1.5)]);
  const across = await save(page, info.outputPath("across.json"));
  expect(across.design.start.fills).toEqual(
    Object.fromEntries(["0,1", "1,1", "2,1", "3,1", "4,1", "5,1"].map((key) => [key, stored(BLUE)])),
  );
  await page.getByRole("button", { name: "Undo" }).click();

  // Backing up to the third cell gives the cells after it what they held before.
  await drag(page, [at(grid, 0.5, 1.5), at(grid, 5.5, 1.5), at(grid, 2.5, 1.5)]);
  const after = await save(page, info.outputPath("after.json"));
  expect(after.design.start.fills).toEqual({
    "0,1": stored(BLUE),
    "1,1": stored(BLUE),
    "2,1": stored(BLUE),
    "3,1": stored(SAND),
    "4,1": stored(BLUE),
  });

  await page.getByRole("button", { name: "Undo" }).click();
  expect((await save(page, info.outputPath("undone.json"))).design.start).toEqual(before.design.start);
});

test("a fill drag from a cell of the active colour erases across gaps, other colours and a turn, and reversing never paints", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Fill");

  // Row 1: cells 0, 1 and 3 in blue, 5 in sand; 5,2 lies past the turn; 6,4 is off the path.
  for (const [x, y] of [
    [0.5, 1.5],
    [1.5, 1.5],
    [3.5, 1.5],
    [5.5, 2.5],
    [6.5, 4.5],
  ] as const) {
    const point = at(grid, x, y);
    await page.mouse.click(point.x, point.y);
  }
  await chooseColour(page, SAND);
  const other = at(grid, 5.5, 1.5);
  await page.mouse.click(other.x, other.y);
  const before = await save(page, info.outputPath("before.json"));
  expect(keys(before.design.start.fills)).toEqual(["0,1", "1,1", "3,1", "5,1", "5,2", "6,4"]);
  expect(before.design.start.fills["0,1"]).toBe(stored(BLUE));
  expect(before.design.start.fills["5,1"]).toBe(stored(SAND));

  // Blue again, the first cell's colour: right along the row, down a cell, then back over everything to the start.
  await chooseColour(page, BLUE);
  await drag(page, [at(grid, 0.5, 1.5), at(grid, 5.5, 1.5), at(grid, 5.5, 2.5), at(grid, 5.5, 1.5), at(grid, 0.5, 1.5)]);
  const after = await save(page, info.outputPath("after.json"));
  expect(after.design.start.fills).toEqual({ "6,4": before.design.start.fills["6,4"] });

  await page.getByRole("button", { name: "Undo" }).click();
  expect((await save(page, info.outputPath("undone.json"))).design.start).toEqual(before.design.start);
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

  // A drag whose first edge already has the active colour erases along the line, and is also one step.
  await drag(page, [at(grid, 1, 1), at(grid, 4, 1)]);
  const erased = await save(page, info.outputPath("erased.json"));
  expect(keys(erased.design.start.borders)).toEqual(["h,0,0", "h,1,0", "v,0,0", "v,0,1", "v,4,1"].sort());
  await page.getByRole("button", { name: "Undo" }).click();
  expect((await save(page, info.outputPath("restored.json"))).design.start).toEqual(perimeter.design.start);
});

test("a perimeter drag from outside the grid replaces another colour and erases its own, whatever the width", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Border");
  const perimeter = ["h,0,0", "h,1,0", "v,0,0", "v,0,1"];
  const all = (color: string, width: number) =>
    Object.fromEntries(perimeter.map((key) => [key, { color: stored(color), width }]));
  const trace = () => drag(page, [at(grid, 1.9, -0.2), at(grid, -0.2, -0.2), at(grid, -0.2, 2)]);

  await chooseColour(page, INK);
  await chooseWidth(page, "thinnest");
  await trace();
  expect((await save(page, info.outputPath("ink.json"))).design.start.borders).toEqual(all(INK, 0.025));

  await chooseColour(page, RED);
  await trace();
  const red = await save(page, info.outputPath("red.json"));
  expect(red.design.start.borders).toEqual(all(RED, 0.025));

  // The same colour at another width erases instead of thickening.
  await chooseWidth(page, "thickest");
  await trace();
  expect((await save(page, info.outputPath("erased.json"))).design.start.borders).toEqual({});
  await page.getByRole("button", { name: "Undo" }).click();
  expect((await save(page, info.outputPath("undone.json"))).design.start).toEqual(red.design.start);
});

test("the border tool shows no hover edge, and neither clicks nor jitter mark or erase an edge", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Border");
  const undo = page.getByRole("button", { name: "Undo" });

  // Hovering on an edge and on a lattice point previews nothing.
  for (const [x, y] of [
    [2.5, 1],
    [3, 2],
  ] as const) {
    const point = at(grid, x, y);
    await page.mouse.move(point.x, point.y, { steps: 4 });
    // Let any hover render before checking that none did.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(stage(page).locator("[data-hover='border']")).toHaveCount(0);
  }

  // Clicks on an edge and on a lattice point, and small wiggles round a lattice point, change nothing.
  for (const [x, y] of [
    [2.5, 1],
    [3, 2],
  ] as const) {
    const point = at(grid, x, y);
    await page.mouse.click(point.x, point.y);
  }
  await drag(page, [at(grid, 3, 2), at(grid, 3.2, 2), at(grid, 2.8, 2.15), at(grid, 3, 1.8), at(grid, 3.15, 2.2)]);
  await expect(undo).toBeDisabled();
  expect((await save(page, info.outputPath("untouched.json"))).design.start.borders).toEqual({});

  // A click on a drawn edge does not erase it, and adds no undo step.
  await drag(page, [at(grid, 2, 1), at(grid, 3, 1)]);
  const drawn = await save(page, info.outputPath("drawn.json"));
  expect(keys(drawn.design.start.borders)).toEqual(["h,2,1"]);
  const edge = at(grid, 2.5, 1);
  await page.mouse.click(edge.x, edge.y);
  await drag(page, [at(grid, 2, 1), at(grid, 2.15, 1.2), at(grid, 1.85, 0.85)]);
  expect((await save(page, info.outputPath("clicked.json"))).design.start).toEqual(drawn.design.start);
  await undo.click();
  expect((await save(page, info.outputPath("undone.json"))).design.start.borders).toEqual({});
  await expect(undo).toBeDisabled();
});

test("the direction a border drag leaves a lattice point picks the edge, and the first edge decides draw or erase", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Border");

  // From lattice point (2,2): right, down, left and up each trace only the edge travelled.
  for (const [x, y] of [
    [3, 2],
    [2, 3],
    [1, 2],
    [2, 1],
  ] as const) {
    await drag(page, [at(grid, 2, 2), at(grid, x, y)]);
  }
  const star = await save(page, info.outputPath("star.json"));
  expect(keys(star.design.start.borders)).toEqual(["h,1,2", "h,2,2", "v,2,1", "v,2,2"]);

  // Leaving along a drawn edge erases it; leaving along an empty one from the same point draws.
  await drag(page, [at(grid, 2, 2), at(grid, 3, 2)]);
  expect(keys((await save(page, info.outputPath("erased.json"))).design.start.borders)).toEqual(["h,1,2", "v,2,1", "v,2,2"]);
  await drag(page, [at(grid, 2, 2), at(grid, 3, 2)]);
  expect((await save(page, info.outputPath("redrawn.json"))).design.start).toEqual(star.design.start);

  // A drag pressed partway along an edge traces along that line and nothing off it.
  await drag(page, [at(grid, 4.5, 4), at(grid, 6, 4)]);
  const along = keys((await save(page, info.outputPath("along.json"))).design.start.borders).filter(
    (key) => !(key in star.design.start.borders),
  );
  expect(along).toEqual(["h,4,4", "h,5,4"]);
});

test("a border drag from an edge of the active colour erases every style across gaps and turns, and retracing never restores", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Border");

  // Row 1 has ink edges 0-2 and a gap; 3-4 is drawn thicker in red; (5,2)-(5,3) lies past the turn; (2,3)-(3,3) is
  // off the path.
  await drag(page, [at(grid, 0, 1), at(grid, 2, 1)]);
  await drag(page, [at(grid, 5, 2), at(grid, 5, 3)]);
  await drag(page, [at(grid, 2, 3), at(grid, 3, 3)]);
  await chooseColour(page, RED);
  await chooseWidth(page, "thickest");
  await drag(page, [at(grid, 3, 1), at(grid, 4, 1)]);
  const before = await save(page, info.outputPath("before.json"));
  const borders = before.design.start.borders;
  expect(keys(borders)).toEqual(["h,0,1", "h,1,1", "h,2,3", "h,3,1", "v,5,2"]);
  expect(borders["h,0,1"]).toEqual({ color: stored(INK), width: 0.075 });
  expect(borders["h,3,1"]).toEqual({ color: stored(RED), width: 0.25 });

  // Ink is the first edge's colour again, while the active width stays thicker than that edge.
  await chooseColour(page, INK);
  // From (0,1) right to (5,1), down to (5,3), then back up and along the row to (1,1).
  await drag(page, [at(grid, 0, 1), at(grid, 5, 1), at(grid, 5, 3), at(grid, 5, 1), at(grid, 1, 1)]);
  const after = await save(page, info.outputPath("after.json"));
  expect(after.design.start.borders).toEqual({ "h,2,3": borders["h,2,3"] });

  await page.getByRole("button", { name: "Undo" }).click();
  expect((await save(page, info.outputPath("undone.json"))).design.start).toEqual(before.design.start);
});

test("a border drag from an edge of another colour draws across mixed colours and gaps, and retracing still removes", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Border");

  // Row 1 has an ink edge, a red one, a gap, and another ink edge.
  await drag(page, [at(grid, 0, 1), at(grid, 1, 1)]);
  await drag(page, [at(grid, 3, 1), at(grid, 4, 1)]);
  await chooseColour(page, RED);
  await drag(page, [at(grid, 1, 1), at(grid, 2, 1)]);
  const before = await save(page, info.outputPath("before.json"));
  const ink = { color: stored(INK), width: 0.075 };
  expect(before.design.start.borders).toEqual({
    "h,0,1": ink,
    "h,1,1": { color: stored(RED), width: 0.075 },
    "h,3,1": ink,
  });

  // Red is active and the first edge is ink, so crossing the edge that is already red must not start erasing.
  await chooseWidth(page, "thickest");
  const red = { color: stored(RED), width: 0.25 };
  await drag(page, [at(grid, 0, 1), at(grid, 5, 1), at(grid, 5, 3)]);
  expect((await save(page, info.outputPath("across.json"))).design.start.borders).toEqual(
    Object.fromEntries(["h,0,1", "h,1,1", "h,2,1", "h,3,1", "h,4,1", "v,5,1", "v,5,2"].map((key) => [key, red])),
  );
  await page.getByRole("button", { name: "Undo" }).click();

  // Retracing round the turn to (3,1) removes every edge it goes back over, the replaced ink one included.
  await drag(page, [at(grid, 0, 1), at(grid, 5, 1), at(grid, 5, 3), at(grid, 5, 1), at(grid, 3, 1)]);
  const after = await save(page, info.outputPath("after.json"));
  expect(after.design.start.borders).toEqual({ "h,0,1": red, "h,1,1": red, "h,2,1": red });

  await page.getByRole("button", { name: "Undo" }).click();
  expect((await save(page, info.outputPath("undone.json"))).design.start).toEqual(before.design.start);
});

test("marks reopened from a file still match their swatch, so a stroke from one erases", async ({ page }, info) => {
  let grid = await setup(page);
  await chooseTool(page, "Fill");
  await chooseColour(page, BLUE);
  await drag(page, [at(grid, 1.5, 1.5), at(grid, 3.5, 1.5)]);
  await chooseTool(page, "Border");
  await chooseColour(page, INK);
  await drag(page, [at(grid, 1, 3), at(grid, 4, 3)]);
  const path = info.outputPath("marks.json");
  const { design } = await save(page, path);
  expect(keys(design.start.fills)).toEqual(["1,1", "2,1", "3,1"]);
  expect(keys(design.start.borders)).toEqual(["h,1,3", "h,2,3", "h,3,3"]);

  await page.reload();
  await open(page, path);
  await expect(stage(page).locator("[data-layer='fill']")).toHaveCount(3);
  grid = await waitForStableGrid(page, COLS, ROWS);
  await chooseTool(page, "Fill");
  await chooseColour(page, BLUE);
  await drag(page, [at(grid, 1.5, 1.5), at(grid, 3.5, 1.5)]);
  await chooseTool(page, "Border");
  await chooseColour(page, INK);
  await drag(page, [at(grid, 1, 3), at(grid, 4, 3)]);
  const erased = await save(page, info.outputPath("erased.json"));
  expect(erased.design.start.fills).toEqual({});
  expect(erased.design.start.borders).toEqual({});
});

test("a border drag from an empty edge draws across drawn edges and turns, and retracing erases what it drew", async ({ page }, info) => {
  const grid = await setup(page);
  await chooseTool(page, "Border");
  await drag(page, [at(grid, 2, 1), at(grid, 3, 1)]);

  // Reverse around the corner and back over an edge that already existed before the stroke.
  await drag(page, [at(grid, 0, 1), at(grid, 4, 1), at(grid, 4, 3), at(grid, 4, 1), at(grid, 2, 1)]);
  const drawn = await save(page, info.outputPath("drawn.json"));
  expect(keys(drawn.design.start.borders)).toEqual(["h,0,1", "h,1,1"]);

  // Undo takes back only this drag.
  await page.getByRole("button", { name: "Undo" }).click();
  expect(keys((await save(page, info.outputPath("undone.json"))).design.start.borders)).toEqual(["h,2,1"]);
});

test("there are no erase controls, and Alt does not turn a drag into an eraser", async ({ page }, info) => {
  const grid = await setup(page);
  for (const tool of ["Fill", "Border"] as const) {
    await chooseTool(page, tool);
    await expect(page.getByRole("button", { name: /erase/i })).toHaveCount(0);
  }

  await drag(page, [at(grid, 1, 1), at(grid, 3, 1)], { alt: true });
  await chooseTool(page, "Fill");
  await drag(page, [at(grid, 0.5, 3.5), at(grid, 2.5, 3.5)], { alt: true });
  const drawn = await save(page, info.outputPath("alt.json"));
  expect(keys(drawn.design.start.borders)).toEqual(["h,1,1", "h,2,1"]);
  expect(keys(drawn.design.start.fills)).toEqual(["0,3", "1,3", "2,3"]);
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
