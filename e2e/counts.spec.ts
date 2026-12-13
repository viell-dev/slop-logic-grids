import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  analyze,
  answerModeButton,
  blankBoard,
  cell,
  chooseAnswerMode,
  exportPuzzle,
  openApp,
  openPuzzleData,
  playInFreshBrowser,
  setMode,
  side,
} from "./helpers";

// Count clues: exactly N cells of one color in a row, a column or a drawn path. The cases below
// build, edit, inspect and save counts. Those at the end need the engine to read version 8.

type Clue = {
  color: "blue" | "yellow";
  count: number;
  target: { kind: "row" | "column"; index: number } | { kind: "path"; cells: number[] };
  display: "start" | "end" | "solid" | "dashed";
};

const RULES = { alternate: false, regionSize: null, regionShape: null, runs: null };

function colorsPuzzle(fields: Record<string, unknown>): Record<string, unknown> {
  return {
    version: 8,
    title: "Counts",
    answerMode: "colors",
    holes: [],
    colors: [],
    edges: [],
    relations: [],
    areas: [],
    differences: [],
    shapes: [],
    counts: [],
    rules: RULES,
    ...fields,
  };
}

const ONE_COUNTS: Clue[] = [
  { color: "blue", count: 1, target: { kind: "row", index: 0 }, display: "start" },
  { color: "blue", count: 1, target: { kind: "path", cells: [3, 4, 1, 2, 5] }, display: "solid" },
];
/** The 3 × 2 example: A1 blue, one blue in row 1 and on a path, and B1–B2 different. */
const EXAMPLE_ONE = colorsPuzzle({
  title: "One crossing",
  width: 3,
  height: 2,
  colors: [[0, "blue"]],
  relations: [[1, 4, "different"]],
  counts: ONE_COUNTS,
});

const TWO_COUNTS: Clue[] = [
  { color: "blue", count: 1, target: { kind: "column", index: 1 }, display: "start" },
  { color: "blue", count: 1, target: { kind: "row", index: 0 }, display: "end" },
  { color: "blue", count: 2, target: { kind: "path", cells: [0, 1, 2, 5] }, display: "solid" },
  { color: "yellow", count: 3, target: { kind: "path", cells: [2, 5, 8, 7, 6, 3] }, display: "dashed" },
];
/** The 3 × 3 example without B2, whose two paths share C1–C2. */
const EXAMPLE_TWO = colorsPuzzle({
  title: "Around the bend",
  width: 3,
  height: 3,
  holes: [4],
  relations: [[0, 1, "same"]],
  counts: TWO_COUNTS,
});

const announcer = (page: Page): Locator => page.getByTestId("announcer");
const editor = (page: Page): Locator => page.getByTestId("count-editor");
const picker = (page: Page): Locator => editor(page).getByTestId("count-picker");
const pickerCell = (page: Page, name: string): Locator =>
  picker(page).getByRole("button", { name: new RegExp(`^${name}[:,]`) });
const keyEntries = (page: Page): Locator => page.getByTestId("count-key-entry");
const paths = (page: Page): Locator => page.getByTestId("count-path");
const labels = (page: Page): Locator => page.getByTestId("count-label");

async function chooseKind(page: Page, kind: "Row" | "Column" | "Path"): Promise<void> {
  const button = editor(page).getByTestId("count-kind").getByRole("button", { name: kind, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

async function chooseIn(page: Page, group: "count-color" | "count-display", name: string | RegExp): Promise<void> {
  const button = editor(page).getByTestId(group).getByRole("button", { name });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

async function setNumber(page: Page, count: number): Promise<void> {
  await editor(page).getByTestId("count-input").fill(String(count));
}

async function saveCount(page: Page): Promise<void> {
  await editor(page).getByTestId("save-count").click();
  await expect(editor(page)).toHaveCount(0);
}

/** The center of a cell of the dialog's board, in page coordinates. */
async function pickerPoint(page: Page, name: string): Promise<{ x: number; y: number }> {
  const box = await pickerCell(page, name).boundingBox();
  if (box === null) throw new Error(`No box for ${name}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Presses the first cell and drags through the others, by mouse or, on touch screens, by finger. */
async function dragPath(page: Page, names: readonly string[], touch: boolean): Promise<void> {
  const points = [];
  for (const name of names) points.push(await pickerPoint(page, name));
  if (!touch) {
    await page.mouse.move(points[0]!.x, points[0]!.y);
    await page.mouse.down();
    for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 6 });
    await page.mouse.up();
    return;
  }
  const session = await page.context().newCDPSession(page);
  const touchAt = (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: point === undefined ? [] : [{ x: Math.round(point.x), y: Math.round(point.y), id: 1 }],
    });
  await touchAt("touchStart", points[0]);
  let previous = points[0]!;
  for (const point of points.slice(1)) {
    for (let step = 1; step <= 6; step += 1) {
      await touchAt("touchMove", {
        x: previous.x + ((point.x - previous.x) * step) / 6,
        y: previous.y + ((point.y - previous.y) * step) / 6,
      });
    }
    previous = point;
  }
  await touchAt("touchEnd");
  await session.detach();
}

async function exportedCounts(page: Page, testInfo: Parameters<typeof exportPuzzle>[1]): Promise<unknown> {
  const { json } = await exportPuzzle(page, testInfo);
  return (json as { counts?: unknown }).counts;
}

test("an author builds the 3 × 2 example with a row label and a dragged path, with undo and redo", async ({ page, isMobile }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Colors");
  await cell(page, "A1").click();
  await side(page, "B1", "B2").press("d");

  await page.getByTestId("add-count").click();
  await expect(editor(page)).toBeVisible();
  await chooseKind(page, "Row");
  await expect(editor(page).getByTestId("count-where")).toHaveText("Row 1: 3 active cells (A1, B1, C1).");
  await setNumber(page, 1);
  await expect(editor(page).getByTestId("count-status")).toHaveText("Exactly 1 of these 3 cells must be blue.");
  await saveCount(page);
  await expect(announcer(page)).toHaveText("Add count 1 blue in row 1");
  await expect(labels(page)).toHaveCount(1);
  await expect(labels(page).first()).toHaveAttribute("data-side", "left");

  await page.getByTestId("add-count").click();
  await chooseKind(page, "Path");
  await expect(editor(page).getByTestId("save-count")).toHaveAttribute("aria-disabled", "true");
  await dragPath(page, ["A2", "B2", "B1", "C1", "C2"], isMobile);
  await expect(editor(page).getByTestId("count-where")).toHaveText("Path A2 → B2 → B1 → C1 → C2, 5 cells.");
  await expect(pickerCell(page, "C2")).toHaveAccessibleName("C2: path end, step 5");
  await setNumber(page, 1);
  await saveCount(page);
  await expect(paths(page)).toHaveCount(1);
  await expect(page.getByTestId("count-badge")).toHaveCount(1);
  await expect(cell(page, "B2")).toHaveAccessibleName("Cell B2: no clue; in count clue 2");
  await expect(cell(page, "B1")).toHaveAccessibleName("Cell B1: no clue; in count clues 1 and 2");

  expect(await exportedCounts(page, testInfo)).toEqual(ONE_COUNTS);

  await page.getByRole("button", { name: /^Undo: Add count 1 blue in the path A2/ }).click();
  await expect(paths(page)).toHaveCount(0);
  await expect(keyEntries(page)).toHaveCount(1);
  await page.keyboard.press("Control+Shift+z");
  await expect(paths(page)).toHaveCount(1);
  await expect(keyEntries(page)).toHaveCount(2);
});

test("the second example is drawn with the keyboard and taps, and both paths along C1–C2 stay apart", async ({ page }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 3);
  await chooseAnswerMode(page, "Colors");
  await cell(page, "B2").press("x");
  await side(page, "A1", "B1").press("s");

  // Column B and row 1, the row's label on the right.
  await page.getByTestId("add-count").click();
  await chooseKind(page, "Column");
  await editor(page).getByTestId("count-line").selectOption({ label: "Column B" });
  await expect(editor(page).getByTestId("count-where")).toHaveText("Column B: 2 active cells (B1, B3).");
  await setNumber(page, 1);
  await saveCount(page);
  await page.getByTestId("add-count").click();
  await chooseKind(page, "Row");
  await pickerCell(page, "C1").click();
  await chooseIn(page, "count-display", "Right");
  await setNumber(page, 1);
  await saveCount(page);
  await expect(labels(page).nth(1)).toHaveAttribute("data-side", "right");

  // C on a cell starts a path there; Shift + Arrow draws on from the end.
  await cell(page, "A1").focus();
  await page.keyboard.press("c");
  await expect(editor(page)).toBeVisible();
  await expect(pickerCell(page, "A1")).toBeFocused();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Backspace");
  await expect(editor(page).getByTestId("count-where")).toHaveText("Path A1 → B1 → C1 → C2, 4 cells.");
  await setNumber(page, 2);
  await saveCount(page);

  // Taps one after another; a stray tap is refused without losing the drawing.
  await page.getByTestId("add-count").click();
  await chooseKind(page, "Path");
  for (const name of ["C1", "C2", "C3", "B3"]) await pickerCell(page, name).click();
  await pickerCell(page, "A1").click();
  await expect(editor(page).getByTestId("count-message")).toHaveText(/A1 is not next to B3/);
  await pickerCell(page, "B2").click({ force: true });
  await expect(editor(page).getByTestId("count-message")).toHaveText(/B2 is cut out/);
  for (const name of ["A3", "A2"]) await pickerCell(page, name).click();
  await chooseIn(page, "count-color", /Yellow/);
  await chooseIn(page, "count-display", "Dashed");
  await setNumber(page, 3);
  await saveCount(page);

  expect(await exportedCounts(page, testInfo)).toEqual(TWO_COUNTS);
  await expect(paths(page)).toHaveCount(2);
  await expect(paths(page).nth(1)).toHaveAttribute("data-style", "dashed");
  // The paths share C1–C2, so they are drawn in different lanes.
  const first = await paths(page).nth(0).locator(".board__count-line").getAttribute("d");
  const second = await paths(page).nth(1).locator(".board__count-line").getAttribute("d");
  expect(first).not.toBe(second);
  expect(first).not.toContain(second!.slice(1, 12));

  // I on C2 names both counts and steps through them; marks never change.
  await cell(page, "C2").focus();
  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("2 counts through it: #3");
  await expect(keyEntries(page).nth(2)).toHaveClass(/is-lit/);
  await page.keyboard.press("i");
  await expect(keyEntries(page).nth(3)).toHaveClass(/is-lit/);
  await expect(paths(page).filter({ has: page.locator(".is-lit") }).or(page.locator(".board__count-path.is-lit"))).toHaveCount(1);
});

test("overlapping counts are edited and removed on their own from the key and the board", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, EXAMPLE_TWO);
  await setMode(page, "Design");

  await keyEntries(page).nth(3).getByTestId("edit-count").click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).getByTestId("count-where")).toHaveText("Path C1 → C2 → C3 → B3 → A3 → A2, 6 cells.");
  await editor(page).getByTestId("reverse-path").click();
  await expect(editor(page).getByTestId("count-where")).toHaveText("Path A2 → A3 → B3 → C3 → C2 → C1, 6 cells.");
  // Tapping an earlier cell cuts the path there; tapping the end takes it back.
  await pickerCell(page, "C3").click();
  await expect(editor(page).getByTestId("count-where")).toHaveText("Path A2 → A3 → B3 → C3, 4 cells.");
  await pickerCell(page, "C3").click();
  await expect(editor(page).getByTestId("count-where")).toHaveText("Path A2 → A3 → B3, 3 cells.");
  await setNumber(page, 5);
  await expect(editor(page).getByTestId("count-status")).toContainText("more than the 3 cells");
  await saveCount(page);
  await expect(announcer(page)).toHaveText(/^Change count #4 to 5 yellow in the path A2 → A3 → B3/);
  await expect(page.getByTestId("count-warning")).toContainText("cannot fit");

  // The row label beside the board opens its own clue.
  await labels(page).nth(1).click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).getByTestId("count-where")).toHaveText("Row 1: 3 active cells (A1, B1, C1).");
  await editor(page).getByTestId("remove-count-clue").click();
  await expect(keyEntries(page)).toHaveCount(3);
  await expect(paths(page)).toHaveCount(2);

  await keyEntries(page).nth(1).getByTestId("remove-count").click();
  await expect(announcer(page)).toHaveText("Remove count #2, 2 blue in the path A1 → … → C2 (4 cells)");
  await expect(paths(page)).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(keyEntries(page)).toHaveCount(4);
  await expect(keyEntries(page).nth(3)).toContainText("Exactly 3 yellow cells in the path C1 → C2 → C3 → B3 → A3 → A2.");
});

test("the dialog refuses an unfinished path, cancels a drag first, and leaves the puzzle unchanged on cancel", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, EXAMPLE_ONE);
  await setMode(page, "Design");
  await page.getByTestId("add-count").click();
  await chooseKind(page, "Path");
  await pickerCell(page, "A1").click();
  await editor(page).getByTestId("save-count").click({ force: true });
  await expect(editor(page).getByRole("alert")).toHaveText(/one more cell/);
  await expect(editor(page)).toBeVisible();

  // Escape during a drag puts the path back and keeps the dialog open.
  const from = await pickerPoint(page, "A1");
  const to = await pickerPoint(page, "C1");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(editor(page).getByTestId("count-where")).toHaveText("Path A1 → B1 → C1, 3 cells.");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).getByTestId("count-where")).toHaveText("Path A1, 1 cell.");

  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  await expect(announcer(page)).toHaveText("Count not added");
  await expect(keyEntries(page)).toHaveCount(2);
});

test("a cutout or a smaller board drops the paths it breaks, says so, and undo brings them back", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, EXAMPLE_ONE);
  await setMode(page, "Design");

  await cell(page, "B1").press("x");
  await expect(page.getByTestId("notice-info").filter({ hasText: "count clue removed" })).toContainText("1 count clue removed.");
  await expect(paths(page)).toHaveCount(0);
  await expect(keyEntries(page)).toHaveCount(1);
  await expect(keyEntries(page).first()).toContainText("A1, C1");
  await page.getByRole("button", { name: "Undo: Cut out B1 (removes 1 count clue)" }).click();
  await expect(paths(page)).toHaveCount(1);

  await page.getByRole("button", { name: "Decrease columns" }).click();
  await expect(page.getByTestId("notice-info").filter({ hasText: "count clue removed" })).toContainText("1 count clue removed.");
  await expect(keyEntries(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Undo: Resize board to 2 × 2 (removes 1 count clue)" }).click();
  await expect(keyEntries(page)).toHaveCount(2);

  // Switching to borders warns about the counts, and undo restores them.
  await answerModeButton(page, "Borders").click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("2 color count clues");
  await page.getByTestId("confirm-dialog").getByRole("button", { name: "Switch and remove" }).click();
  await expect(page.getByTestId("count-key")).toHaveCount(0);
  await expect(page.getByTestId("add-count")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(keyEntries(page)).toHaveCount(2);
});

test("an older file keeps its version until a count is added, and undo returns to it", async ({ page }, testInfo) => {
  const older = { ...EXAMPLE_ONE, version: 7 } as Record<string, unknown>;
  delete older.counts;
  await openApp(page);
  await openPuzzleData(page, older);
  await setMode(page, "Design");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(older);

  await page.getByTestId("add-count").click();
  await chooseKind(page, "Column");
  await saveCount(page);
  expect((await exportPuzzle(page, testInfo)).json).toEqual({
    ...older,
    version: 8,
    counts: [{ color: "blue", count: 1, target: { kind: "column", index: 0 }, display: "start" }],
  });
  await page.keyboard.press("Control+z");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(older);
});

test("on a run board, count labels sit apart from the run trays and name ink and background", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(
    page,
    colorsPuzzle({
      width: 3,
      height: 2,
      answerMode: "both",
      relations: [[1, 2, "different"]],
      differences: [],
      rules: { ...RULES, runs: { ink: "yellow", rows: [[2], null], columns: [null, null, [1]] } },
      counts: [
        { color: "yellow", count: 2, target: { kind: "row", index: 0 }, display: "start" },
        { color: "blue", count: 1, target: { kind: "path", cells: [0, 1, 2, 5] }, display: "dashed" },
      ],
    }),
  );
  await expect(keyEntries(page).nth(0)).toContainText("Exactly 2 ink (yellow) cells in row 1.");
  await expect(keyEntries(page).nth(1)).toContainText("Exactly 1 background (blue) cell in the path A1 → B1 → C1 → C2.");
  await expect(labels(page).first().locator(".count-badge--ink")).toHaveCount(1);
  await expect(page.getByTestId("count-badge").first().locator(".count-badge--background")).toHaveCount(1);
  const label = await labels(page).first().boundingBox();
  const tray = await page.getByTestId("run-row-0").boundingBox();
  expect(label!.x + label!.width).toBeLessThanOrEqual(tray!.x);
  // The relation stays on top of the path and keeps its input.
  await expect(page.locator("svg.board .board__relation")).toHaveCount(1);
});

test("players inspect counts without changing marks, and the key keeps a tally", async ({ page, browser }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, EXAMPLE_TWO);
  await setMode(page, "Design");
  const { file } = await exportPuzzle(page, testInfo);

  await playInFreshBrowser(browser, file, async (player) => {
    const entries = player.getByTestId("count-key-entry");
    await expect(entries).toHaveCount(4);
    await expect(player.getByTestId("legend-count-line")).toBeVisible();
    await expect(player.getByTestId("legend-count-path")).toBeVisible();
    await expect(player.getByRole("complementary", { name: "Play controls" })).toContainText("A count beside a row or column");

    await cell(player, "C1").click();
    await expect(cell(player, "C1")).toHaveAccessibleName(/^Cell C1: blue/);
    await expect(entries.nth(2).getByTestId("count-tally")).toHaveText("So far 1 blue, 0 yellow, 3 blank.");
    await expect(entries.nth(3).getByTestId("count-tally")).toHaveText("So far 0 yellow, 1 blue, 5 blank.");

    await entries.nth(3).getByTestId("show-count").click();
    await expect(entries.nth(3).getByTestId("show-count")).toHaveAttribute("aria-pressed", "true");
    await expect(player.locator(".board__count-path.is-lit")).toHaveAttribute("data-index", "3");
    await expect(player.getByTestId("count-ring")).toHaveCount(6);
    await player.getByTestId("count-label").first().click();
    await expect(player.locator(".board__count-label.is-lit")).toHaveAttribute("data-index", "0");
    await cell(player, "C3").focus();
    await player.keyboard.press("i");
    await expect(player.getByTestId("announcer")).toContainText("C3: 1 count through it: #4");
    await expect(cell(player, "C1")).toHaveAccessibleName(/^Cell C1: blue/);
    await expect(cell(player, "C3")).toHaveAccessibleName(/^Cell C3: uncolored/);
  });
});

// ----- Cases that need the engine to read version 8 -----

test("the 3 × 2 example has one answer, and each change in the issue gives the stated verdict", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, EXAMPLE_ONE);
  await setMode(page, "Design");
  await analyze(page, "unique");

  // The path count from 0 through 5 gives 0, 1, 2, 1, 0 and 0 answers.
  const verdicts = ["none", "unique", "multiple", "unique", "none", "none"] as const;
  for (const [count, verdict] of verdicts.entries()) {
    await keyEntries(page).nth(1).getByTestId("edit-count").click();
    await setNumber(page, count);
    await saveCount(page);
    await analyze(page, verdict);
  }
  await keyEntries(page).nth(1).getByTestId("edit-count").click();
  await setNumber(page, 1);
  // Stopping the path at C1 instead of C2 gives two answers.
  await pickerCell(page, "C2").click();
  await saveCount(page);
  await analyze(page, "multiple");
  await page.keyboard.press("Control+z");
  await keyEntries(page).nth(1).getByTestId("edit-count").click();
  await setNumber(page, 1);
  await saveCount(page);
  await analyze(page, "unique");

  // Reversing, restyling and moving the label leave the answer alone.
  await keyEntries(page).nth(1).getByTestId("edit-count").click();
  await editor(page).getByTestId("reverse-path").click();
  await chooseIn(page, "count-display", "Dashed");
  await saveCount(page);
  await keyEntries(page).nth(0).getByTestId("edit-count").click();
  await chooseIn(page, "count-display", "Right");
  await saveCount(page);
  await analyze(page, "unique");
});

test("the 3 × 3 example has one answer, a player solves it, and a different-colors relation on C1–C2 makes it impossible", async ({ page, browser }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, EXAMPLE_TWO);
  await setMode(page, "Design");
  await analyze(page, "unique");
  const { file } = await exportPuzzle(page, testInfo);

  await playInFreshBrowser(browser, file, async (player) => {
    for (const name of ["C1", "C2", "B3"]) await cell(player, name).click();
    for (const name of ["A1", "B1", "C3", "A3", "A2"]) {
      await cell(player, name).click();
      await cell(player, name).click();
    }
    await player.getByTestId("check").click();
    await expect(player.getByTestId("check-status")).toContainText("Solved");
  });

  await side(page, "C1", "C2").press("d");
  await analyze(page, "none");
});
