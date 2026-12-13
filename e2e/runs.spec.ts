import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { engineLog, holdEngine, settledLog, watchEngine } from "./engine-log";
import {
  analyze,
  answerModeButton,
  blankBoard,
  board,
  cell,
  checkStatus,
  chooseAnswerMode,
  expectCell,
  exportPuzzle,
  NEW_BOARD_FIELDS,
  openApp,
  openPuzzleData,
  playInFreshBrowser,
  readFixture,
  setMode,
  side,
} from "./helpers";

// Row and column runs: authoring clues, the shell around run play, and checks. The board's own
// drawing, strokes and line feedback are covered in run-board.spec.ts.

interface RunCase {
  name: string;
  puzzle: Record<string, unknown> & { rules: Record<string, unknown> };
  status: string;
}

const runCases = readFixture<RunCase[]>("runs.json");

/** A shared fixture by name, allowing the explanation that may follow a colon or comma. */
function runCase(name: string): RunCase["puzzle"] {
  const found = runCases.find(
    (item) => item.name === name || (item.name.startsWith(name) && [":", ","].includes(item.name.charAt(name.length))),
  );
  if (found === undefined) throw new Error(`No run fixture named ${name}`);
  return structuredClone(found.puzzle);
}

const LITTLE_KEY_ROWS = [[2], [1, 1], [2], [1], [2]];
const LITTLE_KEY_COLUMNS = [[], [1, 1], [1, 3], [1, 1], [1]];
/** The unique answer's ink, which a player can enter without marking any background. */
const LITTLE_KEY_INK = ["C1", "D1", "B2", "E2", "C3", "D3", "C4", "B5", "C5"];
const littleKeyFile = fileURLToPath(new URL("../examples/little-key.logic-grid.json", import.meta.url));

/** The only run fills A1, leaving B1 as background. */
function singleMark(ink: "blue" | "yellow") {
  const { rules, ...fields } = runCase("Little key");
  return {
    ...fields,
    title: "Single mark",
    width: 2,
    height: 1,
    rules: { ...rules, runs: { ink, rows: [[1]], columns: [[1], []] } },
  };
}

function runEditor(page: Page) {
  return page.getByRole("dialog", { name: "Run clues" });
}

function runInput(page: Page, axis: "row" | "column", index: number) {
  return page.getByTestId(`run-input-${axis}-${index}`);
}

function line(page: Page, axis: "row" | "column", index: number) {
  return page.getByTestId(`run-${axis}-${index}`);
}

/** Types every clue in order, rows then columns, moving on with Enter, and saves from the last. */
async function typeClues(page: Page, rows: readonly string[], columns: readonly string[]): Promise<void> {
  await expect(runInput(page, "row", 0)).toBeFocused();
  for (const text of [...rows, ...columns]) {
    if (text === "") await page.keyboard.press("Delete");
    else await page.keyboard.type(text);
    await page.keyboard.press("Enter");
  }
  await expect(runEditor(page).getByTestId("save-runs")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(runEditor(page)).toHaveCount(0);
}

/** Opens the clue editor from a clue beside the board and saves one new clue with Ctrl+Enter. */
async function editClueFromBoard(page: Page, axis: "row" | "column", index: number, text: string): Promise<void> {
  await line(page, axis, index).click();
  await expect(runEditor(page)).toBeVisible();
  await expect(runInput(page, axis, index)).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("Control+Enter");
  await expect(runEditor(page)).toHaveCount(0);
}

async function inkCells(page: Page, names: readonly string[]): Promise<void> {
  for (const name of names) {
    await cell(page, name).click();
    await expectCell(page, name, "ink");
  }
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test("an author types ten clues with the keyboard, compares column C orders and saves the puzzle", async ({ page }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 5, 5);
  await chooseAnswerMode(page, "Colors");
  await page.getByTestId("runs-switch").check();
  await expect(page.getByTestId("runs-summary")).toContainText("0 of 10 lines have clues");

  await page.getByTestId("edit-runs").click();
  await expect(runEditor(page)).toBeVisible();
  await expectNoHorizontalScroll(page);
  // Digits need no spaces between runs, so a numeric keypad is enough.
  await typeClues(page, ["2", "11", "2", "1", "2"], ["0", "1 1", "13", "1,1", "1"]);
  await expect(page.getByTestId("announcer")).toHaveText("Change 10 run clues");
  await expect(page.getByTestId("runs-summary")).toContainText("Every line has a clue");
  await expect(line(page, "column", 2)).toBeVisible();
  await analyze(page, "unique");

  await editClueFromBoard(page, "column", 2, "31");
  await expect(page.getByTestId("announcer")).toHaveText("Set column C runs to 3 1");
  await analyze(page, "multiple");
  await expect(page.getByTestId("differences")).toContainText(/ink|background/);
  await editClueFromBoard(page, "column", 2, "2 2");
  await analyze(page, "none");

  await page.getByRole("button", { name: /^Undo: Set column C runs to 2 2/ }).click();
  await page.getByRole("button", { name: /^Undo: Set column C runs to 3 1/ }).click();
  await analyze(page, "unique");

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({
    ...NEW_BOARD_FIELDS,
    answerMode: "colors",
    rules: { runs: { ink: "blue", rows: LITTLE_KEY_ROWS, columns: LITTLE_KEY_COLUMNS } },
  });
});

test("no clue and no ink look different in the editor and stay different in the file", async ({ page }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Colors");
  await page.getByTestId("runs-switch").check();
  await page.getByTestId("edit-runs").click();

  await page.keyboard.type("0");
  await expect(page.getByTestId("run-status-row-0")).toHaveText("No ink");
  await expect(page.getByTestId("run-status-row-1")).toHaveText("No clue");
  await expect(runInput(page, "row", 1)).toHaveAttribute("placeholder", "no clue");

  // A clue that cannot be read blocks saving and says why; one that cannot fit is kept with a warning.
  await runInput(page, "column", 0).fill("10");
  await expect(page.getByTestId("run-status-column-0")).toContainText("Type 0 on its own");
  await runInput(page, "column", 1).fill("3");
  await expect(page.getByTestId("run-status-column-1")).toHaveText("Needs 3, has 2");
  await expect(runEditor(page).getByTestId("save-runs")).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Control+Enter");
  await expect(runEditor(page)).toBeVisible();
  await expect(runInput(page, "column", 0)).toBeFocused();
  await expect(runInput(page, "column", 0)).toHaveAttribute("aria-invalid", "true");
  await expect(runEditor(page).getByRole("alert")).toContainText("Column A needs fixing");
  await page.keyboard.press("Delete");
  await expect(runEditor(page).getByTestId("save-runs")).not.toHaveAttribute("aria-disabled", "true");
  await runEditor(page).getByTestId("save-runs").click();
  await expect(runEditor(page)).toHaveCount(0);

  await expect(page.getByTestId("run-warning")).toContainText("Column B asks for more ink than fits");
  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({ ...NEW_BOARD_FIELDS, rules: { runs: { rows: [[], null], columns: [null, [3], null] } } });

  // Cancelling discards typed changes.
  await line(page, "row", 1).click();
  await page.keyboard.type("1");
  await runEditor(page).getByRole("button", { name: "Cancel" }).click();
  await expect(runEditor(page)).toHaveCount(0);
  await expect(page.getByTestId("announcer")).toHaveText("Run clues unchanged");
});

test("a hole provides the gap between two runs but cannot hold ink", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, runCase("ink on both sides of a hole forms two runs"));
  await setMode(page, "Design");
  await page.getByTestId("edit-runs").click();
  const status = page.getByTestId("run-status-row-0");
  await expect(status).toHaveText("Needs 3 of 3");
  await runInput(page, "row", 0).fill("2");
  await expect(status).toHaveText("Does not fit the holes");
  await runEditor(page).getByTestId("save-runs").click();
  await analyze(page, "none");
});

test("a player solves the little key with ink alone and sees each line react", async ({ browser }) => {
  await playInFreshBrowser(browser, littleKeyFile, async (page) => {
    await expect(page.getByTestId("run-toolbar")).toBeVisible();
    await expect(page.getByTestId("run-tool-ink")).toBeChecked();
    await expect(page.getByTestId("solved-badge")).toBeHidden();
    await expect(checkStatus(page)).not.toContainText("Solved");
    await expectNoHorizontalScroll(page);

    // Ink in A1 contradicts the empty column A at once, while row 1 can still hold its pair.
    await cell(page, "A1").click();
    await expectCell(page, "A1", "ink");
    await expect(line(page, "column", 0)).toHaveAttribute("data-state", "impossible");
    await expect(line(page, "row", 0)).toHaveAttribute("data-state", "open");
    await page.getByTestId("run-undo").click();
    await expectCell(page, "A1", "blank");
    await expect(line(page, "column", 0)).toHaveAttribute("data-state", "satisfied");
    await page.keyboard.press("Control+Shift+Z");
    await expect(line(page, "column", 0)).toHaveAttribute("data-state", "impossible");
    await page.keyboard.press("Control+Z");
    await expect(line(page, "column", 0)).toHaveAttribute("data-state", "satisfied");

    await inkCells(page, LITTLE_KEY_INK.slice(0, -1));
    await expect(page.getByTestId("solved-badge")).toBeHidden();
    await inkCells(page, LITTLE_KEY_INK.slice(-1));
    await expect(page.getByTestId("solved-badge")).toBeVisible();
    await expect(checkStatus(page)).toContainText("Solved!");
    await expect(page.getByTestId("play-progress")).toContainText("9 of 25 cells marked · 9 ink");

    // Taking ink away hides the success at once; undoing that brings it back without asking.
    await page.keyboard.press("3");
    await expect(page.getByTestId("run-tool-erase")).toBeChecked();
    await cell(page, "C5").click();
    await expectCell(page, "C5", "blank");
    await expect(page.getByTestId("solved-badge")).toBeHidden();
    await expect(checkStatus(page)).not.toContainText("Solved");
    await page.getByTestId("run-undo").click();
    await expect(page.getByTestId("solved-badge")).toBeVisible();

    // An explicit check reads the blanks as background and says so.
    await page.getByTestId("check").click();
    await expect(checkStatus(page)).toContainText("16 blank cells were read as background");
  });
});

test("the last ink mark submits a concrete answer and an edit cancels the pending check", async ({ page }) => {
  await watchEngine(page);
  await openApp(page);
  await openPuzzleData(page, singleMark("yellow"));
  expect(await engineLog(page)).toEqual([]);
  await holdEngine(page, true);
  await cell(page, "A1").click();
  await expectCell(page, "B1", "blank");
  const answer = { colors: [[0, "yellow"], [1, "blue"]], edges: [] };
  expect(await engineLog(page)).toMatchObject([{ op: "check", answer, state: "pending" }]);
  await page.getByTestId("run-undo").click();
  await holdEngine(page, false);
  expect(await settledLog(page)).toMatchObject([{ op: "check", state: "dropped" }]);
  await expect(page.getByTestId("solved-badge")).toBeHidden();

  await page.getByTestId("run-redo").click();
  await expect(page.getByTestId("solved-badge")).toBeVisible();
  await expectCell(page, "B1", "blank");
  expect(await settledLog(page)).toMatchObject([
    { op: "check", state: "dropped" },
    { op: "check", answer, status: "valid" },
  ]);
});

test("the checker identifies the missed column by its letter and the ink role", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, singleMark("yellow"));
  await cell(page, "B1").click();
  await expect(line(page, "row", 0)).toHaveAttribute("data-state", "satisfied");
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Column A has no ink. The clue calls for 1.");
});

test("matching every run cannot overrule a relation clue", async ({ page }) => {
  await watchEngine(page);
  await openApp(page);
  await openPuzzleData(page, { ...singleMark("blue"), relations: [[0, 1, "same"]] });
  await cell(page, "A1").click();
  await expect(line(page, "row", 0)).toHaveAttribute("data-state", "satisfied");
  for (const index of [0, 1]) await expect(line(page, "column", index)).toHaveAttribute("data-state", "satisfied");
  expect(await settledLog(page)).toMatchObject([{ op: "check", status: "invalid" }]);
  await expect(page.getByTestId("solved-badge")).toBeHidden();
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("same color");
});

test("tools, marks and clues survive a reload, and the saved file holds no progress", async ({ page }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, runCase("Little key"));
  await page.keyboard.press("2");
  await expect(page.getByTestId("run-tool-background")).toBeChecked();
  await cell(page, "A1").click();
  await expectCell(page, "A1", "background");
  await page.getByTestId("run-tool-ink").check();
  await cell(page, "C1").click();
  await expect(page.getByTestId("save-state")).toContainText("Draft saved");

  await page.reload();
  await expect(board(page)).toBeVisible();
  await expectCell(page, "A1", "background");
  await expectCell(page, "C1", "ink");
  await expect(line(page, "column", 2)).toHaveAttribute("data-state", "open");
  // A reload starts a fresh undo history and claims nothing.
  await expect(page.getByTestId("run-undo")).toBeDisabled();
  await expect(page.getByTestId("solved-badge")).toBeHidden();

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({ version: 4, colors: [], rules: { runs: { rows: LITTLE_KEY_ROWS } } });
});

test("an untouched board of empty lines is only solved when the player checks", async ({ page }) => {
  await openApp(page);
  const puzzle = runCase("Little key");
  puzzle.rules.runs = { ink: "blue", rows: [[], []], columns: [[], []] };
  await openPuzzleData(page, { ...puzzle, width: 2, height: 2, title: "Nothing" });
  await expect(page.getByTestId("solved-badge")).toBeHidden();
  await expect(checkStatus(page)).not.toContainText("Solved");
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Solved!");
  await expect(checkStatus(page)).toContainText("4 blank cells were read as background");
  await expect(page.getByTestId("solved-badge")).toBeVisible();
});

test("without a clue on every line, blanks stay undecided until the player marks them", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, runCase("Little key with column A unclued"));
  await expect(page.getByTestId("run-check-hint")).toBeVisible();
  await inkCells(page, LITTLE_KEY_INK);
  await expect(page.getByTestId("solved-badge")).toBeHidden();
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Mark every cell ink or background before checking");
});

test("both mode combines runs with borders under one undo history", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, runCase("both mode, runs fix the colors and an open side picks the L partition"));
  await expect(page.getByTestId("play-hint")).toContainText("draw or erase a border");
  await inkCells(page, ["A1", "B1", "C1"]);
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Still blank: A2, B2, C2");

  await page.getByTestId("run-tool-background").check();
  for (const name of ["A2", "B2", "C2"]) await cell(page, name).click();
  await expect(page.getByTestId("solved-badge")).toBeHidden();
  await page.getByTestId("check").click();
  await expect(checkStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "bad");

  // The L partition: A1 B1 A2 and C1 B2 C2.
  await side(page, "B1", "C1").click();
  await side(page, "B1", "B2").click();
  await side(page, "A2", "B2").click();
  await page.getByTestId("run-undo").click();
  await expect(side(page, "A2", "B2")).toHaveAccessibleName(/: open/);
  await expect(page.getByTestId("run-undo")).toHaveAccessibleName("Undo: Draw border B1–B2");
  await page.getByTestId("run-redo").click();
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Solved!");
});

test("switching to borders warns about the runs, and undo restores them and the older version", async ({ page }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, {
    version: 2,
    title: "Older row",
    width: 3,
    height: 1,
    answerMode: "colors",
    holes: [],
    colors: [[0, "blue"]],
    edges: [],
    relations: [],
    rules: { alternate: false, regionSize: null },
  });
  await setMode(page, "Design");
  await page.getByTestId("runs-switch").check();
  await editClueFromBoard(page, "row", 0, "1");
  expect((await exportPuzzle(page, testInfo)).json).toMatchObject({ version: 4, rules: { runs: { rows: [[1]] } } });

  await answerModeButton(page, "Borders").click();
  const dialog = page.getByTestId("confirm-dialog");
  await expect(dialog).toContainText("the row and column runs rule and its 1 clue");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("runs-switch")).toBeChecked();
  await answerModeButton(page, "Borders").click();
  await dialog.getByRole("button", { name: "Switch and remove" }).click();
  await expect(page.getByTestId("runs-unavailable")).toBeVisible();

  await page.getByRole("button", { name: /^Undo: Switch to borders only/ }).click();
  await expect(page.getByTestId("runs-switch")).toBeChecked();
  await expect(line(page, "row", 0)).toBeVisible();
  for (const label of [/^Undo: Set row 1 runs to 1/, /^Undo: Turn row and column runs on/]) {
    await page.getByRole("button", { name: label }).click();
  }
  await expect(page.getByTestId("runs-switch")).not.toBeChecked();
  expect((await exportPuzzle(page, testInfo)).json).toMatchObject({ version: 2, rules: { alternate: false } });
});

test("resizing keeps clues on their lines, and the ink color can be swapped", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, runCase("Little key"));
  await setMode(page, "Design");
  await page.getByRole("button", { name: "Increase columns" }).click();
  await page.getByRole("button", { name: "Decrease rows" }).click();
  await page.getByRole("button", { name: "Resize and remove" }).click();
  await expect(line(page, "column", 5)).toBeVisible();
  await expect(line(page, "row", 4)).toHaveCount(0);
  await page.getByTestId("edit-runs").click();
  await expect(runInput(page, "column", 2)).toHaveValue("1 3");
  await expect(runInput(page, "column", 0)).toHaveValue("0");
  await expect(runInput(page, "column", 5)).toHaveValue("");
  await expect(runInput(page, "row", 3)).toHaveValue("1");
  await runEditor(page).getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: /^Undo: Resize board to 6 × 4/ }).click();
  await page.getByRole("button", { name: /^Undo: Resize board to 6 × 5/ }).click();
  await expect(line(page, "row", 4)).toBeVisible();

  // The cell tools follow the ink: the chosen role stays chosen, and key 1 is always ink.
  await expect(page.getByRole("radio", { name: "Ink clue" })).toBeChecked();
  await page.getByTestId("run-ink").getByRole("button", { name: "Yellow" }).click();
  await expect(page.getByRole("radio", { name: "Ink clue" })).toBeChecked();
  await page.keyboard.press("2");
  await expect(page.getByRole("radio", { name: "Background clue" })).toBeChecked();
  await page.keyboard.press("1");
  await expect(page.getByRole("radio", { name: "Ink clue" })).toBeChecked();
  await cell(page, "A1").click();
  await expectCell(page, "A1", "yellow clue, ink");
  await page.getByRole("button", { name: /^Undo: Set A1 ink/ }).click();
  await analyze(page, "unique");

  await setMode(page, "Play");
  await cell(page, "C1").focus();
  await page.keyboard.press("y");
  await expectCell(page, "C1", "ink");
  await page.keyboard.press("b");
  await expectCell(page, "C1", "background");
  await page.keyboard.press("Delete");
  await expectCell(page, "C1", "blank");
});
