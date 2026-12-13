import { expect, test, type Page } from "@playwright/test";
import {
  analyze,
  answerModeButton,
  blankBoard,
  cell,
  checkStatus,
  chooseAnswerMode,
  drawShape,
  exportPuzzle,
  openApp,
  openPuzzleData,
  playInFreshBrowser,
  readFixture,
  setMode,
  setSideClue,
  shapeEditor,
  side,
  templateCell,
} from "./helpers";

// Region shapes: authors draw a template every region must match, turned but never mirrored. The
// template has its own 8 × 8 grid, and cells are named [x, y] from its top-left corner.

interface ShapeExample {
  name: string;
  puzzle: Record<string, unknown> & { title: string };
  status: "none" | "unique" | "multiple";
}

/** The shared region shape examples, which the native and WebAssembly tests also read. */
const examples = readFixture<ShapeExample[]>("shapes.json");

function examplePuzzle(title: string): ShapeExample["puzzle"] {
  const found = examples.find((example) => example.puzzle.title === title);
  if (found === undefined) throw new Error(`shapes.json has no puzzle titled ${title}`);
  return found.puzzle;
}

/** One cell on top and two below: the L that the shared examples use. */
const L_CELLS = [
  [0, 0],
  [0, 1],
  [1, 1],
] as const;

const status = (page: Page) => page.getByTestId("shape-status");

async function pressed(page: Page, cells: readonly (readonly [number, number])[], value: boolean): Promise<void> {
  for (const [x, y] of cells) await expect(templateCell(page, x, y)).toHaveAttribute("aria-pressed", String(value));
}

async function filledCount(page: Page): Promise<number> {
  return shapeEditor(page).locator('[aria-pressed="true"]').count();
}

/** Viewport coordinates of the centers of template cells. */
async function centers(page: Page, cells: readonly (readonly [number, number])[]): Promise<{ x: number; y: number }[]> {
  const points: { x: number; y: number }[] = [];
  for (const [x, y] of cells) {
    const box = await templateCell(page, x, y).boundingBox();
    if (box === null) throw new Error(`Template cell ${x}, ${y} is not on screen`);
    points.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  return points;
}

/** Moves between the given points in small steps, the way a hand would. */
function steps(points: readonly { x: number; y: number }[], count = 5): { x: number; y: number }[] {
  const result: { x: number; y: number }[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]!;
    const to = points[index]!;
    for (let step = 1; step <= count; step += 1) {
      result.push({ x: from.x + ((to.x - from.x) * step) / count, y: from.y + ((to.y - from.y) * step) / count });
    }
  }
  return result;
}

async function mousePress(page: Page, path: readonly (readonly [number, number])[]): Promise<void> {
  const points = await centers(page, path);
  await page.mouse.move(points[0]!.x, points[0]!.y);
  await page.mouse.down();
  for (const point of steps(points)) await page.mouse.move(point.x, point.y);
}

/** A three by two borders-only board with nothing on it yet. */
async function regionBoard(page: Page, title: string): Promise<void> {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");
  await page.getByLabel("Puzzle title").fill(title);
}

test("an author draws an L by dragging, analysis follows it, and a player solves the shared file", async ({
  page,
  browser,
}, testInfo) => {
  await regionBoard(page, "Ls, top left open");
  await page.getByTestId("draw-shape").click();
  const editor = shapeEditor(page);
  await expect(editor).toBeVisible();
  await expect(status(page)).toHaveText("Draw at least one cell.");

  // An empty drawing cannot be used; the editor stays open and says why.
  // The button reads as unavailable but still explains itself when pressed.
  await expect(editor.getByTestId("use-shape")).toHaveAttribute("aria-disabled", "true");
  await editor.getByTestId("use-shape").click({ force: true });
  await expect(editor).toBeVisible();
  await expect(status(page)).toHaveClass(/verdict--bad/);

  // One drag down and to the right fills the L.
  await mousePress(page, [L_CELLS[0], L_CELLS[1], L_CELLS[2]]);
  await page.mouse.up();
  await pressed(page, L_CELLS, true);
  expect(await filledCount(page)).toBe(3);
  await expect(status(page)).toHaveText("3 cells, all connected.");
  await editor.getByTestId("use-shape").click();
  await expect(editor).toHaveCount(0);

  const rule = page.getByTestId("shape-setting").getByTestId("shape-rule");
  await expect(rule).toContainText("3 cells");
  await expect(rule.getByRole("img", { name: /^Region shape: 3 cells, 2 columns by 2 rows/ })).toBeVisible();
  await expect(page.getByTestId("edit-shape")).toBeFocused();
  await expect(page.getByRole("button", { name: "Undo: Set region shape (3 cells)" })).toBeVisible();

  // Two ways to split six cells into Ls; fixing the top left side open leaves one.
  await analyze(page, "multiple");
  await setSideClue(page, "A1", "B1", "open");
  await analyze(page, "unique");
  // Fixing the whole top row open asks for a straight region, which is not an L.
  await setSideClue(page, "B1", "C1", "open");
  await analyze(page, "none");
  await expect(page.getByRole("region", { name: "Analysis" })).toContainText("changing the region size or shape");
  await setSideClue(page, "B1", "C1", null);
  await analyze(page, "unique");

  const { file, json } = await exportPuzzle(page, testInfo);
  // Started from a blank board, which uses version 8 with the run rule off and no area, difference,
  // shape or count clues.
  const example = examplePuzzle("Ls, top left open");
  expect(json).toEqual({
    ...example,
    version: 8,
    areas: [],
    differences: [],
    shapes: [],
    counts: [],
    rules: { ...(example.rules as object), runs: null },
  });

  await playInFreshBrowser(browser, file, async (player) => {
    const playRule = player.getByTestId("shape-rule");
    await expect(player.getByRole("complementary", { name: "Play controls" })).toContainText(
      "Every region has the shape shown below. It may be turned by quarter turns but never flipped over.",
    );
    await expect(playRule).toContainText("Regions may turn but never flip over.");
    await expect(playRule.getByTestId("shape-turns").locator("svg")).toHaveCount(4);
    // Every mirror image of this L is one of its turns, so there is nothing more to exclude.
    await expect(playRule.getByTestId("shape-mirror")).toHaveCount(0);

    // Painting the rows makes straight regions: the answer is read but not accepted.
    for (const [tool, names] of [
      ["blue", ["A1", "B1", "C1"]],
      ["yellow", ["A2", "B2", "C2"]],
    ] as const) {
      await player.getByTestId(`region-tool-${tool}`).check();
      for (const name of names) await cell(player, name).click();
    }
    await expect(player.getByTestId("solved-badge")).toBeHidden();
    await player.getByTestId("check").click();
    await expect(checkStatus(player)).toContainText("Not a solution yet");

    // Repainting two cells makes two Ls, which is recognized without asking.
    await cell(player, "C1").click();
    await player.getByTestId("region-tool-blue").check();
    await cell(player, "A2").click();
    await expect(checkStatus(player)).toContainText("Solved!");

    // Drawn borders work the same way.
    await player.getByRole("button", { name: "Reset" }).click();
    await player.getByTestId("region-tool-border").check();
    for (const [first, second] of [
      ["A1", "A2"],
      ["B1", "B2"],
      ["C1", "C2"],
    ] as const) {
      await side(player, first, second).click();
    }
    await player.getByTestId("check").click();
    await expect(checkStatus(player)).toContainText("Not a solution yet");
    await player.getByRole("button", { name: "Reset" }).click();
    for (const [first, second] of [
      ["B1", "C1"],
      ["B1", "B2"],
      ["A2", "B2"],
    ] as const) {
      await side(player, first, second).click();
    }
    await expect(checkStatus(player)).toContainText("Solved!");
  });
});

test("the template editor works from the keyboard, refuses unfinished drawings, and cancels cleanly", async ({ page }) => {
  await regionBoard(page, "Keyboard shapes");
  const draw = page.getByTestId("draw-shape");
  const editor = shapeEditor(page);
  await draw.click();
  await expect(templateCell(page, 0, 0)).toBeFocused();

  // Cells that only touch at a corner are separate pieces; the drawing may stay that way meanwhile.
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(templateCell(page, 1, 1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText(/^2 cells in 2 separate pieces/);
  await expect(editor.locator(".is-detached")).toHaveCount(1);
  // The button reads as unavailable but still explains itself when pressed.
  await expect(editor.getByTestId("use-shape")).toHaveAttribute("aria-disabled", "true");
  await editor.getByTestId("use-shape").click({ force: true });
  await expect(editor).toBeVisible();
  await expect(status(page)).toHaveClass(/verdict--bad/);

  // While the editor is open, the design shortcuts behind it do nothing.
  await page.keyboard.press("Control+z");
  await page.keyboard.press("3");
  await expect(editor).toBeVisible();
  await pressed(page, [[0, 0], [1, 1]], true);

  // Escape discards the drawing and leaves the puzzle as it was.
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(page.getByTestId("announcer")).toHaveText("Region shape unchanged");
  await expect(draw).toBeFocused();
  await expect(page.getByRole("checkbox", { name: "Cut / restore" })).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Undo: Rename puzzle" })).toBeVisible();

  // Reopening starts from the puzzle's template, which is still none. Connect the L with the keys.
  await draw.click();
  expect(await filledCount(page)).toBe(0);
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(status(page)).toHaveText("3 cells, all connected.");
  await editor.getByTestId("use-shape").focus();
  await page.keyboard.press("Enter");
  await expect(editor).toHaveCount(0);
  await expect(page.getByTestId("shape-rule")).toContainText("3 cells");

  // Editing starts from the template. Delete clears a cell; Cancel keeps the template unchanged.
  await page.getByTestId("edit-shape").click();
  await pressed(page, L_CELLS, true);
  await expect(templateCell(page, 0, 0)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Delete");
  await expect(status(page)).toHaveText(/^2 cells in 2 separate pieces/);
  await editor.getByRole("button", { name: "Cancel" }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByTestId("shape-rule")).toContainText("3 cells");

  // Clearing the drawing points to Remove shape for dropping the rule.
  await page.getByTestId("edit-shape").click();
  await editor.getByRole("button", { name: "Clear" }).click();
  expect(await filledCount(page)).toBe(0);
  await expect(status(page)).toHaveText(/To drop the shape rule instead, cancel and choose Remove shape\./);
  await editor.getByRole("button", { name: "Cancel" }).click();

  // Removing is one undoable step.
  await page.getByTestId("remove-shape").click();
  await expect(page.getByTestId("shape-rule")).toHaveCount(0);
  await expect(draw).toBeFocused();
  await page.getByRole("button", { name: "Undo: Remove region shape" }).click();
  await expect(page.getByTestId("shape-rule")).toContainText("3 cells");
});

test("a changing size hint keeps the grid still and keyboard edits work immediately after a tap", async ({
  page,
  hasTouch,
}) => {
  // The worked example asks for three cells. Its hint grows on the first press and shrinks on the third.
  await openApp(page);
  await page.getByTestId("draw-shape").click();
  const first = templateCell(page, 0, 0);
  const gridTop = () => first.evaluate((cell) => cell.getBoundingClientRect().top);
  const before = await gridTop();
  if (hasTouch) await first.tap();
  else await first.click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await pressed(page, [[0, 0], [1, 0]], true);
  expect(await filledCount(page)).toBe(2);
  expect(await gridTop()).toBeCloseTo(before, 0);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("3 cells, all connected.");
  expect(await gridTop()).toBeCloseTo(before, 0);
});

test("Escape cancels a held press even when the pointer is released on the same cell", async ({ page }) => {
  await openApp(page);
  await page.getByTestId("draw-shape").click();
  await mousePress(page, [[3, 0]]);
  await pressed(page, [[3, 0]], true);
  await page.keyboard.press("Escape");
  await pressed(page, [[3, 0]], false);
  await page.mouse.up();
  await pressed(page, [[3, 0]], false);
  await page.keyboard.press("Space");
  await pressed(page, [[3, 0]], true);
  expect(await filledCount(page)).toBe(1);
});

test("a drag clears from a filled cell, and Escape drops a stroke without closing the editor", async ({ page }) => {
  await regionBoard(page, "Strokes");
  await drawShape(page, [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ]);
  await page.getByTestId("edit-shape").click();

  // Starting on a filled cell clears every cell the drag crosses.
  await mousePress(page, [
    [3, 0],
    [2, 0],
  ]);
  await page.mouse.up();
  await pressed(page, [[0, 0], [1, 0]], true);
  await pressed(page, [[2, 0], [3, 0]], false);

  // Escape during a drag brings back the drawing from before it, and the editor stays open.
  await mousePress(page, [
    [0, 1],
    [0, 3],
  ]);
  await pressed(page, [[0, 1], [0, 2], [0, 3]], true);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(shapeEditor(page)).toBeVisible();
  await pressed(page, [[0, 1], [0, 2], [0, 3]], false);
  expect(await filledCount(page)).toBe(2);

  await shapeEditor(page).getByTestId("use-shape").click();
  await expect(page.getByTestId("shape-rule")).toContainText("2 cells");
  await expect(page.getByRole("button", { name: "Undo: Change region shape (2 cells)" })).toBeVisible();
});

test("touch draws a template without scrolling the page", async ({ page, hasTouch }) => {
  test.skip(!hasTouch, "Touch input needs a touch screen");
  await regionBoard(page, "Touch shapes");
  await page.getByTestId("draw-shape").click();
  const path = await centers(page, [
    [2, 2],
    [2, 4],
    [4, 4],
  ]);
  const scroll = await page.evaluate(() => window.scrollY);
  const session = await page.context().newCDPSession(page);
  try {
    const first = path[0]!;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: first.x, y: first.y }] });
    for (const point of steps(path)) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: point.x, y: point.y }] });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await session.detach();
  }
  await pressed(page, [[2, 2], [2, 3], [2, 4], [3, 4], [4, 4]], true);
  expect(await filledCount(page)).toBe(5);
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  await templateCell(page, 4, 4).tap();
  await expect(status(page)).toHaveText("4 cells, all connected.");
});

test("adding a shape upgrades an opened version 2 file, and undo restores its version and marks", async ({ page }, testInfo) => {
  const pairs = readFixture<{ puzzle: Record<string, unknown> & { title: string } }[]>("modes.json").find(
    ({ puzzle }) => puzzle.title === "Pairs",
  )?.puzzle;
  if (pairs === undefined) throw new Error("Missing Pairs fixture");
  await openApp(page);
  await openPuzzleData(page, pairs);
  await side(page, "A1", "A2").click();
  await expect(page.getByTestId("play-progress")).toHaveText("1 border drawn");

  await setMode(page, "Design");
  await drawShape(page, [
    [0, 0],
    [1, 0],
  ]);
  const shaped = (await exportPuzzle(page, testInfo)).json;
  expect(shaped).toEqual({
    ...pairs,
    version: 3,
    rules: { alternate: false, regionSize: 2, regionShape: { cells: [[0, 0], [1, 0]], transformations: "rotations" } },
  });

  await page.getByRole("button", { name: "Undo: Set region shape (2 cells)" }).click();
  expect((await exportPuzzle(page, testInfo)).json).toEqual(pairs);
  await setMode(page, "Play");
  await expect(page.getByTestId("play-progress")).toHaveText("1 border drawn");

  // Removing the shape keeps version 3: the file only goes back with undo.
  await setMode(page, "Design");
  await page.getByRole("button", { name: "Redo: Set region shape (2 cells)" }).click();
  await page.getByTestId("remove-shape").click();
  expect((await exportPuzzle(page, testInfo)).json).toEqual({
    ...pairs,
    version: 3,
    rules: { alternate: false, regionSize: 2, regionShape: null },
  });

  // The draft keeps the shape through a reload.
  await page.getByRole("button", { name: "Undo: Remove region shape" }).click();
  await page.reload();
  await expect(page.getByTestId("shape-rule")).toContainText("2 cells");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(shaped);
});

test("the worked example takes a shape in Both, and switching to Colors warns before removing it", async ({ page }) => {
  await openApp(page);
  await drawShape(page, L_CELLS);
  await expect(answerModeButton(page, "Both")).toHaveAttribute("aria-pressed", "true");

  await answerModeButton(page, "Colors").click();
  const toColors = page.getByRole("dialog", { name: "Switch to colors only?" });
  await expect(toColors.getByRole("listitem")).toHaveText([
    "1 fixed side clue (border or open)",
    "the region size rule (3 cells)",
    "the region shape rule (3 cells)",
  ]);
  await toColors.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("shape-rule")).toContainText("3 cells");

  await answerModeButton(page, "Colors").click();
  await toColors.getByRole("button", { name: "Switch and remove" }).click();
  await expect(page.getByTestId("shape-setting")).toHaveCount(0);
  await setMode(page, "Play");
  await expect(page.getByTestId("shape-rule")).toHaveCount(0);
  await setMode(page, "Design");
  await page.getByRole("button", { name: "Undo: Switch to colors only" }).click();
  await expect(page.getByTestId("shape-rule")).toContainText("3 cells");

  // Borders-only keeps the shape.
  await answerModeButton(page, "Borders").click();
  await page.getByRole("dialog", { name: "Switch to borders only?" }).getByRole("button", { name: "Switch and remove" }).click();
  await expect(page.getByTestId("shape-rule")).toContainText("3 cells");
});

test("conflicting size and shape rules are explained, and either rule can be removed", async ({ page }) => {
  await regionBoard(page, "Conflicts");
  await drawShape(page, L_CELLS);
  await expect(page.getByTestId("region-warning")).toHaveCount(0);

  // A new size rule starts out agreeing with the shape.
  const sizeSwitch = page.getByRole("switch", { name: /Fixed region size/ });
  await sizeSwitch.check();
  await expect(page.getByRole("spinbutton", { name: "Cells per region" })).toHaveAttribute("aria-valuenow", "3");
  await expect(page.getByTestId("region-warning")).toHaveCount(0);

  await page.getByRole("button", { name: "Decrease cells per region" }).click();
  const warning = page.getByTestId("region-warning");
  await expect(warning).toContainText("The region size rule asks for 2 cells, but the region shape has 3");
  await analyze(page, "none");
  await warning.getByRole("button", { name: "Turn off region size" }).click();
  await expect(sizeSwitch).not.toBeChecked();
  await expect(warning).toHaveCount(0);

  await page.getByRole("button", { name: "Undo: Turn region size off" }).click();
  await expect(warning).toContainText("asks for 2 cells");
  await warning.getByRole("button", { name: "Remove shape" }).click();
  await expect(warning).toHaveCount(0);
  await expect(page.getByTestId("shape-rule")).toHaveCount(0);
  await expect(page.getByRole("spinbutton", { name: "Cells per region" })).toHaveAttribute("aria-valuenow", "2");

  // A shape that cannot fit is kept, explained, and still editable.
  await sizeSwitch.uncheck();
  await drawShape(page, [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ]);
  await expect(warning).toHaveText([
    /6 cells cannot be split evenly into shapes of 4 cells\./,
    /The region shape does not fit on the board in any turn/,
  ]);
  await analyze(page, "none");
  await page.getByRole("button", { name: "Increase columns" }).click();
  await expect(warning).toHaveCount(0);
  await analyze(page, "unique");
});

test("on a board without its top left quarter, regions of three are ambiguous but Ls are unique", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 4, 4);
  await chooseAnswerMode(page, "Borders");
  await page.locator("label.tool", { hasText: "Cut / restore" }).click();
  for (const name of ["A1", "B1", "A2", "B2"]) await cell(page, name).click();
  await page.getByRole("switch", { name: /Fixed region size/ }).check();
  await expect(page.getByRole("spinbutton", { name: "Cells per region" })).toHaveAttribute("aria-valuenow", "3");
  await analyze(page, "multiple");

  await page.getByRole("switch", { name: /Fixed region size/ }).uncheck();
  await drawShape(page, L_CELLS);
  await analyze(page, "unique");
  await page.getByRole("switch", { name: /Fixed region size/ }).check();
  await analyze(page, "unique");
});

test("the shape editor and rule fit a narrow screen in both themes", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await regionBoard(page, "Narrow");
  const overflow = (): Promise<number> =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.getByTestId("draw-shape").or(page.getByTestId("edit-shape")).click();
    const editor = shapeEditor(page);
    await expect(editor).toBeInViewport({ ratio: 1 });
    for (const [x, y] of [
      [0, 0],
      [7, 7],
    ] as const) {
      const box = await templateCell(page, x, y).boundingBox();
      expect(box?.width ?? 0, `template cells are comfortable touch targets in ${scheme}`).toBeGreaterThanOrEqual(30);
    }
    await expect(editor.getByTestId("use-shape")).toBeInViewport();
    expect(await overflow()).toBeLessThanOrEqual(0);
    if ((await filledCount(page)) === 0) {
      for (const [x, y] of [[1, 0], [2, 0], [0, 1], [1, 1]] as const) await templateCell(page, x, y).click();
    }
    await editor.getByTestId("use-shape").click();
    await expect(page.getByTestId("shape-rule")).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await setMode(page, "Play");
    await expect(page.getByTestId("shape-rule").getByTestId("shape-mirror")).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await setMode(page, "Design");
  }
});

for (const example of examples) {
  test(`the shared shape example "${example.name}" opens and analyzes as expected`, async ({ page }) => {
    await openApp(page);
    await openPuzzleData(page, example.puzzle);
    await setMode(page, "Design");
    await analyze(page, example.status);
  });
}
