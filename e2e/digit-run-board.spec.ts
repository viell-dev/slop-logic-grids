import { expect, test, type Locator, type Page } from "@playwright/test";

// The digit board's side of shading run clues (version 13): clue margins and their line states,
// shading that follows linked digits, independent shading marks, margin keyboard and touch use, and
// how the margins share the board's footprint. Authoring the clues and the shade tool's cycling
// belong to the shell and have their own specs.

type Line = number[] | null;

function shadedPuzzle(shading: { rows: Line[]; columns: Line[]; digits: number[] | null }, givens: [number, number][] = [[0, 1], [2, 4], [6, 1]]) {
  const puzzle = {
    version: 13,
    title: "Even picture",
    width: 4,
    height: 4,
    givens,
    rules: { boxes: { width: 2, height: 2 }, groups: [], shading },
  };
  return { name: "even-picture.logic-grid.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(puzzle)) };
}

const EVEN = { rows: [null, null, [1, 1], [2]], columns: [null, null, null, [2]], digits: [2, 4] };
const ANSWER = [1, 2, 4, 3, 4, 3, 1, 2, 2, 1, 3, 4, 3, 4, 2, 1];

// Analysis draws answer boards with the same test IDs, so look only at the main board.
const frame = (page: Page): Locator => page.locator("#digit-board-frame");
const board = (page: Page): Locator => frame(page).getByTestId("digit-board");
const cell = (page: Page, id: number): Locator => frame(page).getByTestId(`digit-cell-${id}`);
const run = (page: Page, axis: "row" | "column", index: number): Locator => frame(page).getByTestId(`digit-run-${axis}-${index}`);

async function setMode(page: Page, mode: "Design" | "Play"): Promise<void> {
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: mode }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-mode", mode.toLowerCase());
}

async function openPuzzle(page: Page, file: ReturnType<typeof shadedPuzzle>, mode: "Design" | "Play" = "Play"): Promise<void> {
  await page.goto("./");
  await page.getByTestId("switch-to-digits").click();
  await expect(board(page)).toBeVisible();
  await page.getByTestId("file-input").setInputFiles(file);
  await expect(run(page, "row", 0)).toBeAttached();
  await setMode(page, mode);
}

async function press(page: Page, id: number, key: string): Promise<void> {
  await cell(page, id).click();
  await page.keyboard.press(key);
}

async function expectStates(page: Page, rows: string[], columns: string[]): Promise<void> {
  for (const [index, state] of rows.entries()) await expect(run(page, "row", index)).toHaveAttribute("data-state", state);
  for (const [index, state] of columns.entries()) await expect(run(page, "column", index)).toHaveAttribute("data-state", state);
}

test("the margins print each clue and shading follows the linked digits, givens included", async ({ page }) => {
  await openPuzzle(page, shadedPuzzle(EVEN));
  await expect(run(page, "row", 2).locator(".digit-run__numbers")).toHaveText("11");
  await expect(run(page, "row", 3).locator(".digit-run__numbers")).toHaveText("2");
  await expect(run(page, "column", 3).locator(".digit-run__numbers")).toHaveText("2");
  await expect(frame(page).getByRole("list", { name: "Row clues" }).getByRole("listitem")).toHaveCount(4);
  // List items read their contents: hidden words for the clue and state, beside the printed numbers.
  await expect(run(page, "row", 2).locator(".visually-hidden")).toHaveText("Row 3 clue 1 1, still open");
  await expect(run(page, "row", 0).locator(".visually-hidden")).toHaveText("Row 1 has no clue");
  await expectStates(page, ["unclued", "unclued", "open", "open"], ["unclued", "unclued", "unclued", "open"]);

  await expect(cell(page, 0)).toHaveAttribute("data-shade", "clear");
  await expect(cell(page, 2)).toHaveAttribute("data-shade", "shaded");
  await expect(cell(page, 2)).toHaveAccessibleName("Cell C1: 4, given, shaded");
  await expect(cell(page, 1)).toHaveAttribute("data-shade", "undecided");
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: empty");

  await press(page, 1, "2");
  await expect(cell(page, 1)).toHaveAttribute("data-shade", "shaded");
  await page.keyboard.press("Delete");
  await expect(cell(page, 1)).toHaveAttribute("data-shade", "undecided");

  // A shaded run of one at the top of column D can never become the run of 2 the clue asks for.
  await press(page, 3, "2");
  await press(page, 7, "3");
  await expect(run(page, "column", 3)).toHaveAttribute("data-state", "impossible");
  await expect(run(page, "column", 3).locator(".visually-hidden")).toHaveText("Column D clue 2, impossible so far");
  await page.keyboard.press("Delete");
  await press(page, 3, "Delete");
  await expect(run(page, "column", 3)).toHaveAttribute("data-state", "open");

  for (const [id, digit] of ANSWER.entries()) {
    if (id === 0 || id === 2 || id === 6) continue;
    await press(page, id, String(digit));
  }
  await expectStates(page, ["unclued", "unclued", "satisfied", "satisfied"], ["unclued", "unclued", "unclued", "satisfied"]);
  await expect(frame(page).locator('[data-shade="shaded"]')).toHaveCount(8);
  await expect(frame(page).locator('[data-shade="undecided"]')).toHaveCount(0);
});

test("shading never covers digits, notes, conflicts or the selection ring", async ({ page }) => {
  await openPuzzle(page, shadedPuzzle(EVEN));
  const given = cell(page, 2);
  const value = given.locator(".digit-board__value");
  await expect(value).toBeVisible();
  const colors = await given.evaluate((element) => {
    const digit = element.querySelector(".digit-board__value")!;
    const shade = element.querySelector(".digit-board__shade")!;
    return {
      cell: getComputedStyle(element).backgroundColor,
      digit: getComputedStyle(digit).backgroundColor,
      digitLayer: Number(getComputedStyle(digit).zIndex),
      shadeLayer: Number(getComputedStyle(shade).zIndex),
    };
  });
  expect(colors.digit).not.toBe(colors.cell);
  expect(colors.digitLayer).toBeGreaterThan(colors.shadeLayer);

  // A shaded entry that conflicts keeps its wavy underline; the selected shaded cell keeps its ring.
  await press(page, 3, "4");
  await expect(cell(page, 3)).toHaveAttribute("data-shade", "shaded");
  await expect(cell(page, 3)).toHaveAccessibleName(/shaded, conflict$/);
  await expect(cell(page, 3).locator(".digit-board__value")).toHaveCSS("text-decoration-style", "wavy");
  await expect(cell(page, 3)).toHaveAttribute("aria-selected", "true");
  const ring = await cell(page, 3).evaluate((element) => getComputedStyle(element, "::after").boxShadow);
  expect(ring).not.toBe("none");
});

test("independent shading shows marks the shell passes and reports cell choices with the shade tool", async ({ page }) => {
  await openPuzzle(page, shadedPuzzle({ ...EVEN, digits: null }));
  await expect(frame(page).locator('[data-shade="undecided"]')).toHaveCount(16);
  await expect(run(page, "row", 2)).toHaveAttribute("data-state", "open");

  // Without the tool a click only selects and keeps shading as it is.
  await cell(page, 8).click();
  await expect(cell(page, 8)).toHaveAttribute("aria-selected", "true");
  await expect(cell(page, 8)).toHaveAttribute("data-shade", "undecided");

  const tool = page.getByTestId("digit-shade-tool");
  await tool.click();
  await cell(page, 9).click();
  await expect(cell(page, 9)).toHaveAttribute("aria-selected", "true");
  await expect(cell(page, 9)).not.toHaveAttribute("data-shade", "undecided");
  // Space marks the selected cell and leaves the selection where it is.
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, 10)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Space");
  await expect(cell(page, 10)).not.toHaveAttribute("data-shade", "undecided");
  await expect(cell(page, 10)).toHaveAttribute("aria-selected", "true");
  await expect(cell(page, 10)).toBeFocused();
});

test("design margins are toolbars of clue buttons with arrow keys and one Tab stop each", async ({ page }) => {
  await openPuzzle(page, shadedPuzzle(EVEN), "Design");
  const rows = frame(page).getByRole("toolbar", { name: "Row clues" });
  const columns = frame(page).getByRole("toolbar", { name: "Column clues" });
  await expect(rows.getByRole("button")).toHaveCount(4);
  await expect(columns.getByRole("button")).toHaveCount(4);
  await expect(run(page, "row", 2)).toHaveAccessibleName("Edit: Row 3 clue 1 1, open");
  await expect(run(page, "column", 0)).toHaveAccessibleName("Edit: Column A has no clue");
  await expect(rows.locator('[tabindex="0"]')).toHaveCount(1);

  await run(page, "row", 0).focus();
  await page.keyboard.press("ArrowDown");
  await expect(run(page, "row", 1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(run(page, "row", 3)).toBeFocused();
  await expect(run(page, "row", 3)).toHaveAttribute("tabindex", "0");
  await expect(run(page, "row", 0)).toHaveAttribute("tabindex", "-1");
  await page.keyboard.press("ArrowRight");
  await expect(run(page, "row", 3)).toBeFocused();

  await run(page, "column", 1).focus();
  await page.keyboard.press("ArrowRight");
  await expect(run(page, "column", 2)).toBeFocused();

  // Shading is never chosen on a design cell, even when a cell is clicked.
  await cell(page, 5).click();
  await expect(cell(page, 5)).toHaveAttribute("data-shade", "undecided");
  await expect(run(page, "row", 1)).toHaveClass(/is-active/);
  await expect(run(page, "column", 1)).toHaveClass(/is-active/);
});

test("the margins share the board's footprint and line up with the cells", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openPuzzle(page, shadedPuzzle(EVEN));
  const shaded = frame(page).getByTestId("digit-shaded-board");
  const outer = await shaded.boundingBox();
  const grid = await board(page).boundingBox();
  expect(outer).not.toBeNull();
  expect(grid).not.toBeNull();
  // Margins one and a quarter cells deep on a 4×4 board share a square footprint with the grid.
  expect(Math.abs(outer!.width - outer!.height)).toBeLessThan(2);
  expect(grid!.width / outer!.width).toBeCloseTo(4 / 5.25, 2);
  expect(grid!.x + grid!.width).toBeLessThanOrEqual(360);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll).toBeLessThanOrEqual(360);
  for (const index of [0, 3]) {
    const item = (await run(page, "row", index).boundingBox())!;
    const first = (await cell(page, index * 4).boundingBox())!;
    expect(Math.abs(item.y + item.height / 2 - (first.y + first.height / 2))).toBeLessThan(2);
    const column = (await run(page, "column", index).boundingBox())!;
    const top = (await cell(page, index).boundingBox())!;
    expect(Math.abs(column.x + column.width / 2 - (top.x + top.width / 2))).toBeLessThan(2);
  }
  const size = await run(page, "row", 2).locator(".digit-run__number").first().evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(size).toBeGreaterThanOrEqual(12);
});

test("the longest 9×9 clues stay inside their margins at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const lines = (first: Line): Line[] => [first, null, null, null, null, null, null, null, [9]];
  const file = {
    name: "long.logic-grid.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 13,
        title: "Long clues",
        width: 9,
        height: 9,
        givens: [],
        rules: { boxes: { width: 3, height: 3 }, groups: [], shading: { rows: lines([1, 1, 1, 1, 1]), columns: lines([1, 2, 1, 2, 1]), digits: null } },
      }),
    ),
  };
  await page.goto("./");
  await page.getByTestId("switch-to-digits").click();
  await page.getByTestId("file-input").setInputFiles(file);
  await expect(run(page, "row", 0)).toHaveAttribute("data-state", "open");
  for (const axis of ["row", "column"] as const) {
    const item = (await run(page, axis, 0).boundingBox())!;
    const numbers = run(page, axis, 0).locator(".digit-run__number");
    await expect(numbers).toHaveCount(5);
    for (const box of await numbers.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().toJSON() as DOMRect))) {
      expect(box.left).toBeGreaterThanOrEqual(item.x - 0.5);
      expect(box.top).toBeGreaterThanOrEqual(item.y - 0.5);
      expect(box.right).toBeLessThanOrEqual(item.x + item.width + 0.5);
      expect(box.bottom).toBeLessThanOrEqual(item.y + item.height + 0.5);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const cellBox = (await cell(page, 0).boundingBox())!;
  expect(cellBox.width).toBeGreaterThanOrEqual(21);
});

test("taps choose cells and margins on touch screens", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Touch needs the mobile project");
  await openPuzzle(page, shadedPuzzle({ ...EVEN, digits: null }));
  await page.getByTestId("digit-shade-tool").tap();
  await cell(page, 12).tap();
  await expect(cell(page, 12)).toHaveAttribute("aria-selected", "true");
  await expect(cell(page, 12)).not.toHaveAttribute("data-shade", "undecided");
  await setMode(page, "Design");
  const box = (await run(page, "column", 3).boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(24);
  await run(page, "column", 3).tap();
  await expect(cell(page, 12)).toHaveAttribute("data-shade", "undecided");
});

test("forced colors keep a hatch on shaded cells and outline impossible clues", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openPuzzle(page, shadedPuzzle({ ...EVEN, columns: [null, null, null, [3, 1]] }));
  await expect(run(page, "column", 3)).toHaveAttribute("data-state", "impossible");
  await expect(run(page, "column", 3)).toHaveCSS("border-top-width", "3px");
  const hatch = await cell(page, 2).locator(".digit-board__shade").evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(hatch).toContain("repeating-linear-gradient");
});

test("puzzles without shading keep the plain board", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("switch-to-digits").click();
  await expect(board(page)).toBeVisible();
  await expect(frame(page).locator("[data-testid^='digit-run-']")).toHaveCount(0);
  await expect(frame(page).locator("[data-shade]")).toHaveCount(0);
  await expect(frame(page).getByTestId("digit-shaded-board")).toHaveCount(0);
  await expect(board(page).locator("xpath=..")).toHaveId("digit-board-frame");
});

test("small answer boards show shading and satisfied clues", async ({ page }) => {
  await openPuzzle(page, shadedPuzzle(EVEN), "Design");
  await page.getByTestId("analyze").click();
  await expect(page.locator("[data-verdict]")).toHaveAttribute("data-verdict", "unique", { timeout: 20_000 });
  const reveal = page.locator("details").filter({ has: page.getByText("Show the answer") });
  await reveal.getByText("Show the answer").click();
  const answer = reveal.getByTestId("digit-shaded-board");
  await expect(answer).toBeVisible();
  await expect(answer.getByTestId("digit-run-row-2")).toHaveAttribute("data-state", "satisfied");
  await expect(answer.getByTestId("digit-run-column-3")).toHaveAttribute("data-state", "satisfied");
  await expect(answer.getByTestId("digit-run-row-2").locator(".visually-hidden")).toHaveText("Row 3 clue 1 1, satisfied");
  await expect(answer.locator('[data-shade="shaded"]')).toHaveCount(8);
  await expect(answer.locator('[data-shade="undecided"]')).toHaveCount(0);
  // The board inside keeps the 260-pixel cap of answer boards; the margins add to it.
  expect((await answer.getByTestId("digit-board").boundingBox())!.width).toBeLessThanOrEqual(261);
});
