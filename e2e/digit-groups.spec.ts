import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Custom digit groups in the Sudoku shell: the group editor, saving and undoing groups, files,
// drafts, the inspect key, conflicts, analysis and a fresh player solving a shared file. Drawing
// group marks on the board and the key's own layout have their own specs.

const example = (name: string): string => fileURLToPath(new URL(`../examples/${name}.logic-grid.json`, import.meta.url));

const THREE_AND_TWO = "......12...3....";
const CROSSING = `
...78..6.
78..6.43.
2..13..8.
.9......3
.2.....9.
4......1.
.4..23..8
.78.5..24
.3..78...
`;
const CROSSING_ANSWER = "314785269785269431269134587697512843821346795453897612546923178978651324132478956";

// Analysis draws answer boards with the same cell IDs, so look only at the main board.
const cell = (page: Page, id: number): Locator => page.locator("#digit-board-frame").getByTestId(`digit-cell-${id}`);
const editor = (page: Page): Locator => page.getByTestId("digit-group-editor");
const entries = (page: Page): Locator => page.getByTestId("digit-group-entry");
const entry = (page: Page, index: number): Locator => page.locator(`[data-testid="digit-group-entry"][data-index="${index}"]`);
const announcer = (page: Page): Locator => page.getByTestId("announcer");
const analysisVerdict = (page: Page): Locator => page.getByTestId("analysis-status").locator("[data-verdict]");

async function openSudoku(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByTestId("switch-to-digits").click();
  await expect(page.getByTestId("digit-board")).toBeVisible();
}

async function setMode(page: Page, mode: "Design" | "Play"): Promise<void> {
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: mode }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-mode", mode.toLowerCase());
}

async function pasteGrid(page: Page, text: string): Promise<void> {
  await page.getByTestId("digit-paste").fill(text);
  await page.getByTestId("digit-paste-apply").click();
}

async function analyze(page: Page, verdict: "unique" | "multiple" | "none"): Promise<void> {
  await page.getByTestId("analyze").click();
  await expect(analysisVerdict(page)).toHaveAttribute("data-verdict", verdict, { timeout: 20_000 });
}

/** Taps on touch devices and clicks elsewhere, so both kinds of pointer pick cells. */
async function press(target: Locator, testInfo: TestInfo): Promise<void> {
  if (testInfo.project.use.hasTouch) await target.tap();
  else await target.click();
}

/** Opens the editor for a new group, picks cells by pointer and saves. */
async function addGroup(page: Page, cells: readonly number[], testInfo: TestInfo): Promise<void> {
  await page.getByTestId("add-digit-group").click();
  await expect(editor(page)).toBeVisible();
  for (const id of cells) await press(editor(page).getByTestId(`group-cell-${id}`), testInfo);
  await editor(page).getByTestId("save-digit-group").click();
  await expect(editor(page)).toHaveCount(0);
}

async function saveFile(page: Page, testInfo: TestInfo): Promise<{ path: string; json: Record<string, unknown> }> {
  const downloading = page.waitForEvent("download");
  await page.getByTestId("export").click();
  const download = await downloading;
  const path = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(path);
  return { path, json: JSON.parse(await readFile(path, "utf8")) as Record<string, unknown> };
}

async function enterDigits(page: Page, answer: string, givens: ReadonlySet<number>): Promise<void> {
  for (const [id, digit] of [...answer].entries()) {
    if (givens.has(id)) continue;
    await cell(page, id).click();
    await page.keyboard.press(digit);
  }
}

const givenCells = (text: string): Set<number> =>
  new Set([...text.replace(/\s+/gu, "")].flatMap((symbol, id) => (symbol === "." ? [] : [id])));

test.beforeEach(async ({ page }) => {
  await openSudoku(page);
});

test("first use is unchanged Sudoku and a new board stays version 11 without groups", async ({ page }, testInfo) => {
  await expect(page.locator(".app")).toHaveAttribute("data-mode", "play");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Morning squares");
  await expect(page.getByTestId("digit-group-key")).toHaveCount(0);
  await expect(page.getByTestId("digit-rules")).not.toContainText("custom group");

  await setMode(page, "Design");
  await expect(page.getByTestId("add-digit-group")).toBeVisible();
  expect((await saveFile(page, testInfo)).json.version).toBe(11);

  await page.getByTestId("digit-blank-4").click();
  await page.getByTestId("digit-boxes").uncheck();
  await pasteGrid(page, THREE_AND_TWO);
  const { json } = await saveFile(page, testInfo);
  expect(json.version).toBe(11);
  expect(json.rules).toEqual({ boxes: null });
});

test("an author builds Three and two with pointer and keyboard, then edits, undoes and removes groups", async ({ page }, testInfo) => {
  await setMode(page, "Design");
  await page.getByTestId("digit-blank-4").click();
  await pasteGrid(page, THREE_AND_TWO);
  await analyze(page, "multiple");

  // Group 1 by pointer. One cell cannot be saved; the dialog explains and stays open.
  await page.getByTestId("add-digit-group").click();
  await press(editor(page).getByTestId("group-cell-5"), testInfo);
  await expect(editor(page).getByTestId("group-cell-5")).toHaveAttribute("aria-pressed", "true");
  await expect(editor(page).getByTestId("save-digit-group")).toHaveAttribute("aria-disabled", "true");
  // The button stays operable so a press can say why it does not save.
  await editor(page).getByTestId("save-digit-group").click({ force: true });
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).getByTestId("group-status")).toContainText("at least 2 cells");
  await press(editor(page).getByTestId("group-cell-9"), testInfo);
  await press(editor(page).getByTestId("group-cell-14"), testInfo);
  await expect(editor(page).getByTestId("group-status")).toContainText("3 cells: B2, B3, C4");
  await editor(page).getByTestId("save-digit-group").click();
  await expect(editor(page)).toHaveCount(0);
  await expect(page.getByTestId("digit-undo")).toHaveAttribute("aria-label", "Undo: Add Group 1 (B2, B3, C4)");
  await expect(entries(page)).toHaveCount(1);
  await expect(entry(page, 0)).toContainText("B2");
  await analyze(page, "multiple");

  // Group 2 by keyboard: the dialog opens on A1; arrows move and Space toggles.
  await page.getByTestId("add-digit-group").click();
  await expect(editor(page).getByTestId("group-cell-0")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect(editor(page).getByTestId("group-cell-5")).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(editor(page).getByTestId("group-cell-10")).toHaveAttribute("aria-pressed", "true");
  await expect(editor(page).getByTestId("group-status")).toContainText("may leave 2 digits out");
  await editor(page).getByTestId("save-digit-group").focus();
  await page.keyboard.press("Enter");
  await expect(entries(page)).toHaveCount(2);
  await analyze(page, "unique");

  // Saved groups survive other edits.
  await page.getByTestId("digit-boxes").uncheck();
  await page.getByTestId("digit-boxes").check();
  await page.getByTestId("digit-title").fill("Three and two");
  await expect(entries(page)).toHaveCount(2);

  // A cancelled edit changes nothing; a saved one is one step.
  await entry(page, 1).getByTestId("edit-digit-group").click();
  await expect(editor(page).getByTestId("group-cell-10")).toHaveAttribute("aria-pressed", "true");
  await press(editor(page).getByTestId("group-cell-10"), testInfo);
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  await expect(page.getByTestId("digit-undo")).toHaveAttribute("aria-label", "Undo: Rename puzzle");

  await entry(page, 1).getByTestId("edit-digit-group").click();
  await press(editor(page).getByTestId("group-cell-10"), testInfo);
  await press(editor(page).getByTestId("group-cell-12"), testInfo);
  await editor(page).getByTestId("save-digit-group").click();
  await expect(page.getByTestId("digit-undo")).toHaveAttribute("aria-label", "Undo: Change Group 2 (B2, A4)");
  await analyze(page, "none");
  await page.getByTestId("digit-undo").click();
  await analyze(page, "unique");
  await page.keyboard.press("Control+Shift+Z");
  await expect(entry(page, 1)).toContainText("A4");
  await page.getByTestId("digit-undo").click();

  const saved = await saveFile(page, testInfo);
  expect(saved.json).toEqual({
    version: 12,
    title: "Three and two",
    width: 4,
    height: 4,
    givens: [[6, 1], [7, 2], [11, 3]],
    rules: { boxes: { width: 2, height: 2 }, groups: [[5, 9, 14], [5, 10]] },
  });

  // The draft keeps the groups across a reload, with the history starting afresh.
  await page.reload();
  await expect(page.locator(".app")).toHaveAttribute("data-mode", "design");
  await expect(entries(page)).toHaveCount(2);

  // Removing every group keeps version 12; undo brings a group back.
  await entry(page, 1).getByTestId("remove-digit-group").click();
  await entry(page, 0).getByTestId("remove-digit-group").click();
  await expect(entries(page)).toHaveCount(0);
  const empty = await saveFile(page, testInfo);
  expect(empty.json.version).toBe(12);
  expect(empty.json.rules).toEqual({ boxes: { width: 2, height: 2 }, groups: [] });
  await page.getByTestId("digit-undo").click();
  await expect(entries(page)).toHaveCount(1);
  await expect(page.getByTestId("digit-undo")).toHaveAttribute("aria-label", "Undo: Remove Group 2");
});

test("repeats in a group are flagged while designing and playing, short groups need not hold every digit", async ({ page }) => {
  await page.getByTestId("file-input").setInputFiles(example("three-and-two"));
  await expect(page.getByTestId("notice-info")).toContainText("Opened");
  await expect(page.getByTestId("digit-group-key")).toBeVisible();
  await expect(page.getByTestId("digit-rules")).toContainText("each of the 2 custom groups must all differ");

  // The full answer that obeys Group 1 and only breaks Group 2, at B2 and C3.
  await enterDigits(page, "1234341221434321", givenCells(THREE_AND_TWO));
  await expect(page.getByTestId("digit-conflicts")).toContainText("Group 2 has two 4s (B2, C3).");
  await expect(page.getByTestId("digit-conflicts")).not.toContainText("Group 1");
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);
  await page.getByTestId("check").click();
  await expect(page.getByTestId("check-status")).toContainText("Group 2 has two 4s (B2, C3).");

  // Changing the entries to the unique answer is recognized as solved.
  await enterDigits(page, "1234431221433421", givenCells(THREE_AND_TWO));
  await expect(page.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });

  // The same conflict as givens is editable in Design and goes away when changed.
  await setMode(page, "Design");
  await cell(page, 5).click();
  await page.keyboard.press("4");
  await cell(page, 10).click();
  await page.keyboard.press("4");
  await expect(page.getByTestId("digit-design-conflicts")).toContainText("Group 2 has two 4s (B2, C3).");
  await page.keyboard.press("2");
  await expect(page.getByTestId("digit-design-conflicts")).toHaveCount(0);
});

test("Four hooks works with and without boxes", async ({ page }) => {
  await page.getByTestId("file-input").setInputFiles(example("four-hooks"));
  await expect(page.getByTestId("notice-info")).toContainText("Opened");
  await setMode(page, "Design");
  await expect(entries(page)).toHaveCount(4);
  await analyze(page, "unique");
  await page.getByTestId("digit-boxes").check();
  await expect(entries(page)).toHaveCount(4);
  await analyze(page, "none");
});

test("Crossing nine: diagonals from presets, inspecting E5 and a fresh player solving the shared file", async ({ page, browser }, testInfo) => {
  // Author and export, then enter every missing digit in a second browser context.
  // Allow time for both workflows and closing the context under parallel load.
  test.setTimeout(90_000);
  await setMode(page, "Design");
  await pasteGrid(page, CROSSING);
  await page.getByTestId("digit-title").fill("Crossing nine");

  for (const preset of ["group-main-diagonal", "group-other-diagonal"]) {
    await page.getByTestId("add-digit-group").click();
    await editor(page).getByTestId(preset).click();
    await expect(editor(page).getByTestId("group-status")).toContainText("9 cells");
    await expect(editor(page).getByTestId("group-status")).toContainText("every digit once");
    await expect(editor(page).getByTestId("group-cell-40")).toHaveAttribute("aria-pressed", "true");
    await editor(page).getByTestId("save-digit-group").click();
  }
  await expect(entries(page)).toHaveCount(2);
  await analyze(page, "unique");

  // I on E5 shows Group 1, then Group 2, then none. Highlighting is not an edit.
  const undoLabel = await page.getByTestId("digit-undo").getAttribute("aria-label");
  await cell(page, 40).click();
  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("Showing Group 1");
  await expect(announcer(page)).toContainText("Group 1 of 2 containing E5");
  await expect(entry(page, 0).getByTestId("show-digit-group")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("Group 2 of 2 containing E5");
  await expect(entry(page, 1).getByTestId("show-digit-group")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("No group is shown");
  await expect(entry(page, 1).getByTestId("show-digit-group")).toHaveAttribute("aria-pressed", "false");
  await cell(page, 1).click();
  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("B1 is in no custom group");
  await expect(page.getByTestId("digit-undo")).toHaveAttribute("aria-label", undoLabel!);

  // Show from the key brings the board into view.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await entry(page, 1).getByTestId("show-digit-group").click();
  await expect(page.locator("#digit-board-frame")).toBeInViewport({ ratio: 0.5 });
  await expect(announcer(page)).toContainText("Showing Group 2");

  const { path, json } = await saveFile(page, testInfo);
  expect(json.rules).toEqual({
    boxes: { width: 3, height: 3 },
    groups: [
      [0, 10, 20, 30, 40, 50, 60, 70, 80],
      [8, 16, 24, 32, 40, 48, 56, 64, 72],
    ],
  });

  // A fresh player opens the shared file and solves it.
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = testInfo.project.use;
  const context = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL });
  const player = await context.newPage();
  await openSudoku(player);
  await player.getByTestId("file-input").setInputFiles(path);
  await expect(player.getByRole("heading", { level: 1 })).toHaveText("Crossing nine");
  await expect(player.getByTestId("digit-group-key")).toBeVisible();
  await expect(player.getByTestId("edit-digit-group")).toHaveCount(0);
  await enterDigits(player, CROSSING_ANSWER, givenCells(CROSSING));
  await expect(player.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });
  await context.close();
});

test("a paste of another size asks before removing groups, and a paste of the same size keeps them", async ({ page }, testInfo) => {
  await setMode(page, "Design");
  await page.getByTestId("digit-blank-4").click();
  await addGroup(page, [0, 5], testInfo);

  await pasteGrid(page, THREE_AND_TWO);
  await expect(entries(page)).toHaveCount(1);
  await expect(page.getByTestId("confirm-dialog")).toHaveCount(0);

  await pasteGrid(page, CROSSING);
  const confirm = page.getByTestId("confirm-dialog");
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText("Group 1: A1, B2");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("gridcell")).toHaveCount(16);
  await expect(entries(page)).toHaveCount(1);
  await expect(page.getByTestId("digit-paste")).not.toHaveValue("");

  await page.getByTestId("digit-paste-apply").click();
  await confirm.getByRole("button", { name: "Use grid and remove groups" }).click();
  await expect(page.getByRole("gridcell")).toHaveCount(81);
  await expect(entries(page)).toHaveCount(0);
  await expect(page.getByTestId("digit-undo")).toHaveAttribute("aria-label", "Undo: Use a pasted grid and remove 1 custom group");
  await page.getByTestId("digit-undo").click();
  await expect(page.getByRole("gridcell")).toHaveCount(16);
  await expect(entries(page)).toHaveCount(1);
});
