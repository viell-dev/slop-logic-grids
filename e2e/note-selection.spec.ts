import { expect, test, type Locator, type Page } from "@playwright/test";
import { openApp, openPuzzleData, readFixture, setMode } from "./helpers";

// Choosing several cells for pencil notes on the digit board: dragging, adding cells by tap,
// keyboard selection, cancelled gestures, and a linked shading grid. Each test runs with a mouse in
// the desktop project and with a finger in the mobile one.

const board = (page: Page): Locator => page.getByTestId("digit-board");
const cell = (page: Page, id: number): Locator => page.getByTestId(`digit-cell-${id}`);
const count = (page: Page): Locator => page.getByTestId("digit-note-count");
const addCells = (page: Page): Locator => page.getByTestId("digit-add-cells");
const key = (page: Page, digit: number): Locator => page.getByTestId(`digit-key-${digit}`);

/**
 * A plain 4×4 grid. B1 (cell 1) and B2 (cell 5) are givens, and each test enters a digit in C2
 * (cell 6) first, so a row of empty cells has locked cells between them.
 */
const plain = {
  version: 12,
  title: "Pencil batches",
  width: 4,
  height: 4,
  givens: [
    [1, 2],
    [5, 4],
  ],
  rules: { boxes: { width: 2, height: 2 }, groups: [] },
};

type Point = { x: number; y: number };

async function centerOf(page: Page, id: number): Promise<Point> {
  const box = (await cell(page, id).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Drags through the centers of the cells in order, jumping straight from one to the next so the
 * board has to fill in the cells between. A finger uses raw touch events, as a phone sends them.
 */
async function drag(page: Page, touch: boolean, ids: number[], end: "release" | "cancel" | "escape" = "release"): Promise<void> {
  const points: Point[] = [];
  for (const id of ids) points.push(await centerOf(page, id));
  const [first, ...rest] = points;
  if (touch) {
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [first!] });
    // A first short move passes the tap allowance, as a real finger does before it travels.
    await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: first!.x + 8, y: first!.y }] });
    for (const point of rest) await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
    if (end === "escape") await page.keyboard.press("Escape");
    await client.send("Input.dispatchTouchEvent", { type: end === "cancel" ? "touchCancel" : "touchEnd", touchPoints: [] });
    await client.detach();
    return;
  }
  await page.mouse.move(first!.x, first!.y);
  await page.mouse.down();
  await page.mouse.move(first!.x + 8, first!.y);
  for (const point of rest) await page.mouse.move(point.x, point.y);
  if (end === "escape") await page.keyboard.press("Escape");
  await page.mouse.up();
}

async function tap(page: Page, touch: boolean, id: number): Promise<void> {
  if (touch) await cell(page, id).tap();
  else await cell(page, id).click();
}

/** Exactly these cells read as selected, and the pad counts them. */
async function expectChosen(page: Page, ids: number[]): Promise<void> {
  await expect(count(page)).toHaveText(`${ids.length} selected`);
  await expect(board(page).locator('[aria-selected="true"]')).toHaveCount(ids.length);
  for (const id of ids) await expect(cell(page, id)).toHaveAttribute("aria-selected", "true");
}

async function expectActive(page: Page, id: number): Promise<void> {
  await expect(cell(page, id)).toHaveClass(/\bis-selected\b/);
  await expect(board(page).locator(".is-selected")).toHaveCount(1);
}

async function openPlain(page: Page): Promise<void> {
  await openApp(page);
  await openPuzzleData(page, plain);
  await expect(board(page)).toBeVisible();
  await board(page).scrollIntoViewIfNeeded();
  await cell(page, 6).click();
  await page.keyboard.press("3");
  await expect(cell(page, 6)).toHaveAccessibleName("Cell C2: 3");
  await page.getByTestId("digit-notes").click();
  await expect(page.getByTestId("digit-notes")).toHaveAttribute("aria-pressed", "true");
}

test("a drag over locked cells chooses only empty ones, and 2 and 4 note them all in one step each", async ({ page, hasTouch }) => {
  await openPlain(page);
  // Along the top row over B1, down to D2, then back over C2 and B2 to A2.
  await drag(page, hasTouch, [0, 3, 7, 4]);
  await expectChosen(page, [0, 2, 3, 7, 4]);
  await expectActive(page, 4);
  await expect(board(page)).toHaveAttribute("aria-multiselectable", "true");
  for (const id of [1, 5, 6]) await expect(cell(page, id)).toHaveAttribute("aria-selected", "false");

  await key(page, 2).click();
  await key(page, 4).click();
  for (const id of [0, 2, 3, 7, 4]) await expect(cell(page, id)).toHaveAccessibleName(/: notes 2 4$/);
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: 2, given");
  await expect(cell(page, 6)).toHaveAccessibleName("Cell C2: 3");
  await expectChosen(page, [0, 2, 3, 7, 4]);

  await page.getByTestId("digit-undo").click();
  for (const id of [0, 2, 3, 7, 4]) await expect(cell(page, id)).toHaveAccessibleName(/: notes 2$/);
  await page.getByTestId("digit-redo").click();
  for (const id of [0, 2, 3, 7, 4]) await expect(cell(page, id)).toHaveAccessibleName(/: notes 2 4$/);

  await drag(page, hasTouch, [0, 2]);
  await expectChosen(page, [0, 2]);
  await page.getByTestId("digit-erase").click();
  for (const id of [0, 2]) await expect(cell(page, id)).toHaveAccessibleName(/: empty$/);
  for (const id of [3, 7, 4]) await expect(cell(page, id)).toHaveAccessibleName(/: notes 2 4$/);
  await page.getByTestId("digit-undo").click();
  for (const id of [0, 2]) await expect(cell(page, id)).toHaveAccessibleName(/: notes 2 4$/);
});

test("Add cells takes a nonadjacent pair, a tap takes a cell out again, and Single cell returns to one", async ({ page, hasTouch }) => {
  await openPlain(page);
  await tap(page, hasTouch, 0);
  await expectChosen(page, [0]);
  await addCells(page).click();
  await expect(addCells(page)).toHaveAttribute("aria-pressed", "true");
  await tap(page, hasTouch, 15);
  await expectChosen(page, [0, 15]);
  await expectActive(page, 15);
  await tap(page, hasTouch, 10);
  await expectChosen(page, [0, 15, 10]);
  await tap(page, hasTouch, 10);
  await expectChosen(page, [0, 15]);
  // A given only takes the active cell.
  await tap(page, hasTouch, 1);
  await expectChosen(page, [0, 15]);
  await expectActive(page, 1);
  await expect(cell(page, 1)).toHaveAttribute("aria-selected", "false");

  await key(page, 4).click();
  for (const id of [0, 15]) await expect(cell(page, id)).toHaveAccessibleName(/: notes 4$/);
  // A mixed selection gains the note where it is missing, then loses it everywhere.
  await tap(page, hasTouch, 3);
  await expectChosen(page, [0, 15, 3]);
  await key(page, 4).click();
  for (const id of [0, 15, 3]) await expect(cell(page, id)).toHaveAccessibleName(/: notes 4$/);
  await key(page, 4).click();
  for (const id of [0, 15, 3]) await expect(cell(page, id)).toHaveAccessibleName(/: empty$/);

  // An assistive click soon after a tap still counts once.
  await cell(page, 12).dispatchEvent("click");
  await expectChosen(page, [0, 15, 3, 12]);

  // A drag while adding cells keeps the cells already chosen.
  await drag(page, hasTouch, [8, 9]);
  await expectChosen(page, [0, 15, 3, 12, 8, 9]);

  await page.getByTestId("digit-single-note").click();
  await expect(addCells(page)).toHaveAttribute("aria-pressed", "false");
  await expectChosen(page, [9]);
  await expect(board(page).locator(".is-picked")).toHaveCount(0);
  // A plain tap now replaces the selection.
  await tap(page, hasTouch, 13);
  await expectChosen(page, [13]);
});

test("Shift+arrows extend, Space toggles, and arrows replace unless cells are being added", async ({ page }) => {
  await openPlain(page);
  await cell(page, 0).click();
  await cell(page, 0).focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expectActive(page, 1);
  await expectChosen(page, [0]);
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await expectActive(page, 6);
  await page.keyboard.press("Shift+ArrowDown");
  await expectChosen(page, [0, 2, 10]);
  await expect(cell(page, 10)).toBeFocused();
  await page.keyboard.press("Space");
  await expectChosen(page, [0, 2]);
  await page.keyboard.press("Space");
  await expectChosen(page, [0, 2, 10]);
  await page.keyboard.press("3");
  for (const id of [0, 2, 10]) await expect(cell(page, id)).toHaveAccessibleName(/: notes 3$/);

  await page.keyboard.press("ArrowLeft");
  await expectChosen(page, [9]);
  await expectActive(page, 9);

  await addCells(page).click();
  await expect(cell(page, 9)).toBeFocused();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expectActive(page, 14);
  await expectChosen(page, [9, 10]);
  await page.keyboard.press("Space");
  await expectChosen(page, [9, 10, 14]);

  await page.keyboard.press("Escape");
  await expectChosen(page, [14]);
  await expect(addCells(page)).toHaveAttribute("aria-pressed", "false");
  await expect(cell(page, 14)).toBeFocused();
});

test("a cancelled drag leaves the selection as it was and taps nothing", async ({ page, hasTouch }) => {
  await openPlain(page);
  await tap(page, hasTouch, 8);
  await expectChosen(page, [8]);
  if (hasTouch) {
    await drag(page, true, [0, 3], "cancel");
  } else {
    await drag(page, false, [0, 3], "escape");
  }
  await expectChosen(page, [8]);
  await expectActive(page, 8);
  await expect(board(page).locator(".is-picked")).toHaveCount(0);
  // The next tap still works as usual.
  await tap(page, hasTouch, 12);
  await expectChosen(page, [12]);
});

test("a selection never outlives Notes, nor carries into Design", async ({ page, hasTouch }) => {
  await openPlain(page);
  await drag(page, hasTouch, [8, 11]);
  await expectChosen(page, [8, 9, 10, 11]);
  await expect(cell(page, 9)).toHaveClass(/\bis-picked\b/);

  await page.getByTestId("digit-notes").click();
  await expect(board(page)).not.toHaveAttribute("aria-multiselectable");
  await expect(board(page).locator(".is-picked")).toHaveCount(0);
  await expect(board(page).locator('[aria-selected="true"]')).toHaveCount(1);
  await expect(board(page)).toHaveCSS("touch-action", "manipulation");

  await page.getByTestId("digit-notes").click();
  await expectChosen(page, [11]);
  await drag(page, hasTouch, [12, 13]);
  await expectChosen(page, [12, 13]);
  await setMode(page, "Design");
  await expect(board(page).locator(".is-picked")).toHaveCount(0);
  await expect(board(page)).not.toHaveAttribute("aria-multiselectable");
  await setMode(page, "Play");
  await expect(board(page).locator(".is-picked")).toHaveCount(0);
});

test("reloading keeps the notes alone, and opening another puzzle drops the selection", async ({ page, hasTouch }) => {
  await openPlain(page);
  await drag(page, hasTouch, [8, 11]);
  await addCells(page).click();
  await key(page, 4).click();
  await page.reload();
  const notes = page.getByTestId("digit-notes");
  await expect(notes).toHaveAttribute("aria-pressed", "false");
  await expect(cell(page, 9)).toHaveAccessibleName(/notes 4$/);
  await notes.click();
  await expect(addCells(page)).toHaveAttribute("aria-pressed", "false");
  await expectChosen(page, [0]);
  await tap(page, hasTouch, 1);
  await expectChosen(page, []);
  await drag(page, hasTouch, [8, 11]);
  await expectChosen(page, [8, 9, 10, 11]);
  await openPuzzleData(page, readFixture("../examples/prime-time.logic-grid.json"));
  await expect(notes).toHaveAttribute("aria-pressed", "false");
  await notes.click();
  // The new puzzle starts at a given, which can't take notes.
  await expectChosen(page, []);
  await key(page, 4).click();
  await expect(page.getByTestId("digit-undo")).toBeDisabled();
});

test("a linked shading grid takes a drag in Notes and keeps its run clues", async ({ page, hasTouch }) => {
  await openApp(page);
  await openPuzzleData(page, readFixture("../examples/even-picture.logic-grid.json"));
  await board(page).scrollIntoViewIfNeeded();
  await page.getByTestId("digit-notes").click();
  await expect(board(page)).toHaveCSS("touch-action", "pinch-zoom");
  // Row 2 holds a given at C2 (cell 6).
  await drag(page, hasTouch, [4, 7]);
  await expectChosen(page, [4, 5, 7]);
  await key(page, 2).click();
  for (const id of [4, 5, 7]) await expect(cell(page, id)).toHaveAccessibleName(/: notes 2(,|$)/);
  await expect(page.getByTestId("digit-runs-row")).toBeVisible();
  await expect(page.getByTestId("digit-runs-column")).toBeVisible();
  // Run clues are outside the gesture area, so the page still scrolls from them.
  await expect(page.getByTestId("digit-runs-row")).not.toHaveCSS("touch-action", "none");
});

test("chosen cells have a dashed inset outline and no pattern over their notes, in forced colors too", async ({ page, hasTouch }) => {
  await openPlain(page);
  await drag(page, hasTouch, [8, 10]);
  await expectChosen(page, [8, 9, 10]);
  const after = (id: number) =>
    cell(page, id).evaluate((element) => {
      const style = getComputedStyle(element, "::after");
      return { outline: style.outlineStyle, offset: parseFloat(style.outlineOffset), image: style.backgroundImage, shadow: style.boxShadow, border: style.borderStyle };
    });
  const picked = await after(9);
  expect(picked.outline).toBe("dashed");
  expect(picked.offset).toBeLessThan(0);
  expect(picked.image).toBe("none");
  const active = await after(10);
  expect(active.outline).toBe("dashed");
  expect(active.image).toBe("none");
  expect(active.shadow).not.toBe("none");
  await expect(cell(page, 4)).not.toHaveClass(/\bis-picked\b/);

  await page.emulateMedia({ forcedColors: "active" });
  expect((await after(9)).outline).toBe("dashed");
  expect((await after(10)).border).toBe("solid");
  expect((await after(10)).outline).toBe("dashed");
});
