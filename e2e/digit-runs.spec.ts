import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

// Run clues on a digit board (version 13): authoring clues and the shading rule in the run editor,
// analysis and undo, playing a puzzle whose shading follows its digits, and playing one whose
// shading is an answer of its own with the shade tool. The board's own drawing of clues and shading
// has its own spec.

/** A 4 × 4 board with A1 = 1, C1 = 4 and C2 = 1, as in the composition example. */
const EVEN_GIVENS = "1.4...1.........";
/** Row by row: the only answer once 2 and 4 are shaded under the three run clues. */
const EVEN_ANSWER = "1243431221343421";
const EVEN_GIVEN_CELLS = new Set([0, 2, 6]);
/** A shading that satisfies Row 3 = 1 1, Row 4 = 2 and Column D = 2. */
const INDEPENDENT_SHADED = new Set([9, 11, 14, 15]);

const cell = (page: Page, id: number): Locator => page.locator("#digit-board-frame").getByTestId(`digit-cell-${id}`);
const runEditor = (page: Page): Locator => page.getByTestId("digit-run-editor");
const runInput = (page: Page, axis: "row" | "column", index: number): Locator =>
  runEditor(page).getByTestId(`digit-run-input-${axis}-${index}`);
const analysisVerdict = (page: Page): Locator => page.getByTestId("analysis-status").locator("[data-verdict]");
const checkVerdict = (page: Page): Locator => page.getByTestId("check-status").locator("[data-verdict]");
const announcer = (page: Page): Locator => page.getByTestId("announcer");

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

/** Opens the run editor, types each listed clue, picks the shading rule and saves. */
async function editRuns(
  page: Page,
  clues: Partial<Record<`${"row" | "column"}-${number}`, string>>,
  rule: { digits: readonly number[] } | "independent" | null = null,
): Promise<void> {
  await page.getByTestId("edit-digit-runs").click();
  await expect(runEditor(page)).toBeVisible();
  for (const [line, text] of Object.entries(clues)) {
    const [axis, index] = line.split("-") as ["row" | "column", string];
    await runInput(page, axis, Number(index)).fill(text ?? "");
  }
  if (rule === "independent") await runEditor(page).getByTestId("shade-mode-independent").check();
  else if (rule !== null) {
    await runEditor(page).getByTestId("shade-mode-digits").check();
    for (let digit = 1; digit <= 4; digit += 1) {
      const box = runEditor(page).getByTestId(`shade-by-digit-${digit}`);
      if (rule.digits.includes(digit)) await box.check();
      else await box.uncheck();
    }
  }
  await runEditor(page).getByTestId("save-digit-runs").click();
  await expect(runEditor(page)).toHaveCount(0);
}

async function enterDigits(page: Page, answer: string, givens: ReadonlySet<number>): Promise<void> {
  for (const [id, digit] of [...answer].entries()) {
    if (givens.has(id)) continue;
    await cell(page, id).click();
    await page.keyboard.press(digit);
  }
}

async function evenPicture(page: Page): Promise<void> {
  await setMode(page, "Design");
  await pasteGrid(page, EVEN_GIVENS);
  await editRuns(page, { "row-2": "1 1", "row-3": "2", "column-3": "2" }, { digits: [2, 4] });
}

test.beforeEach(async ({ page }) => {
  await openSudoku(page);
});

test("an author adds run clues linked to even digits, sees a live explanation, analyzes and undoes", async ({ page }) => {
  await setMode(page, "Design");
  await pasteGrid(page, EVEN_GIVENS);
  await expect(page.getByTestId("digit-run-settings")).toBeVisible();
  await expect(page.getByTestId("remove-digit-runs")).toHaveCount(0);
  await analyze(page, "multiple");

  await page.getByTestId("edit-digit-runs").click();
  await expect(runEditor(page)).toBeVisible();
  await expect(runInput(page, "row", 0)).toBeFocused();
  // A new rule starts from the even digits, and the preview shades the given 4 but not the 1s.
  await expect(runEditor(page).getByTestId("shade-by-digit-2")).toBeChecked();
  await expect(runEditor(page).getByTestId("shade-by-digit-4")).toBeChecked();
  await expect(runEditor(page).getByTestId("shade-by-digit-1")).not.toBeChecked();
  await expect(runEditor(page).getByTestId("digit-run-explanation")).toHaveText(
    "A cell is shaded exactly when its digit is one of 2 and 4 (the even digits). Every other cell stays clear.",
  );
  const preview = runEditor(page).getByTestId("digit-run-preview");
  await expect(preview.locator('[data-shade="shaded"]', { hasText: "4" }).first()).toBeVisible();

  // Picking digits changes the sentence and preview at once; the preset brings the even digits back.
  await runEditor(page).getByTestId("shade-by-digit-4").uncheck();
  await expect(runEditor(page).getByTestId("digit-run-explanation")).toContainText("its digit is 2.");
  await runEditor(page).getByTestId("shade-by-digit-1").check();
  await expect(runEditor(page).getByTestId("digit-run-explanation")).toContainText("one of 1 and 2.");
  await runEditor(page).getByTestId("shade-preset-even").click();
  await expect(runEditor(page).getByTestId("shade-by-digit-1")).not.toBeChecked();
  await expect(runEditor(page).getByTestId("shade-by-digit-4")).toBeChecked();

  // A bad clue explains itself and blocks saving; blank and 0 mean different things.
  await runInput(page, "row", 2).fill("5");
  await expect(runEditor(page).getByTestId("digit-run-error-row-2")).toContainText("at most 4");
  await runEditor(page).getByTestId("save-digit-runs").click({ force: true });
  await expect(runEditor(page)).toBeVisible();
  await runInput(page, "row", 2).fill("1 1");
  await runInput(page, "row", 3).fill("2");
  await runInput(page, "column", 3).fill("2");
  await expect(runEditor(page).getByTestId("digit-run-preview-row-2")).toHaveText("1 1");
  await expect(runEditor(page).getByTestId("digit-run-status")).toContainText("3 lines have clues");
  await runEditor(page).getByTestId("save-digit-runs").click();
  await expect(runEditor(page)).toHaveCount(0);

  await expect(page.getByTestId("digit-run-summary").locator("li")).toHaveText(["Row 3: 1 1", "Row 4: 2", "Column D: 2"]);
  await expect(page.getByTestId("digit-run-rule")).toContainText("one of 2 and 4");
  await expect(page.getByTestId("digit-undo")).toHaveAttribute("aria-label", "Undo: Add run clues");
  await analyze(page, "unique");

  // Undo takes the clues away and redo brings them back; analysis notices both.
  await page.getByTestId("digit-undo").click();
  await expect(page.getByTestId("digit-run-summary")).toHaveCount(0);
  await expect(analysisVerdict(page)).toHaveAttribute("data-verdict", "outdated");
  await page.getByTestId("digit-redo").click();
  await expect(page.getByTestId("digit-run-summary")).toContainText("Column D: 2");

  // Other rule edits keep the clues.
  await page.getByTestId("digit-boxes").uncheck();
  await page.getByTestId("digit-boxes").check();
  await expect(page.getByTestId("digit-run-summary")).toContainText("Row 3: 1 1");
  await analyze(page, "unique");
});

test("removing any one clue leaves two answers, and a run of 3 in column D leaves none", async ({ page }) => {
  await evenPicture(page);
  await analyze(page, "unique");
  for (const line of ["row-2", "row-3", "column-3"] as const) {
    await editRuns(page, { [line]: "" });
    await analyze(page, "multiple");
    await page.getByTestId("digit-undo").click();
  }
  await editRuns(page, { "column-3": "3" });
  await expect(page.getByTestId("digit-run-total")).toContainText("Column D calls for 3 shaded cells");
  await expect(page.getByTestId("digit-run-column-3")).toHaveAttribute("data-state", "impossible");
  await analyze(page, "none");

  // A lone 0 is an explicit unshaded line, distinct from no clue.
  await editRuns(page, { "row-0": "0" });
  await expect(page.getByTestId("digit-run-summary")).toContainText("Row 1: no shaded cells");
  await page.getByTestId("edit-digit-runs").click();
  await expect(runInput(page, "row", 0)).toHaveValue("0");
  await expect(runInput(page, "row", 1)).toHaveValue("");
  await runEditor(page).getByTestId("cancel-digit-runs").click();
  await expect(announcer(page)).toHaveText("The run clues are unchanged");

  // Remove is one undoable step.
  await page.getByTestId("remove-digit-runs").click();
  await expect(page.getByTestId("digit-run-summary")).toHaveCount(0);
  await expect(page.getByTestId("digit-undo")).toHaveAttribute("aria-label", "Undo: Remove run clues");
  await page.getByTestId("digit-undo").click();
  await expect(page.getByTestId("digit-run-summary")).toContainText("Row 1: no shaded cells");
});

test("a board of another size asks before dropping run clues", async ({ page }) => {
  await evenPicture(page);
  await pasteGrid(page, `${".".repeat(80)}1`);
  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText("Run clues (Row 3: 1 1 · Row 4: 2 · Column D: 2)");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("digit-run-summary")).toContainText("Row 3: 1 1");
  await pasteGrid(page, `${".".repeat(80)}1`);
  await page.getByRole("dialog").getByRole("button", { name: "Use grid and remove run clues" }).click();
  await expect(page.getByTestId("digit-run-summary")).toHaveCount(0);
  await page.getByTestId("digit-undo").click();
  await expect(page.getByTestId("digit-run-summary")).toContainText("Row 3: 1 1");
});

test("a player solves the linked puzzle, with the rule explained and hints withheld", async ({ page }, testInfo) => {
  await evenPicture(page);
  const downloading = page.waitForEvent("download");
  await page.getByTestId("export").click();
  const download = await downloading;
  const path = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(path);
  const file = JSON.parse(await readFile(path, "utf8")) as { version: number; rules: Record<string, unknown> };
  expect(file.version).toBe(13);
  expect(Object.keys(file.rules)).toEqual(["boxes", "groups", "shading"]);
  expect(file.rules.shading).toEqual({ rows: [null, null, [1, 1], [2]], columns: [null, null, null, [2]], digits: [2, 4] });

  await setMode(page, "Play");
  await expect(page.getByTestId("digit-rules")).toContainText("one of 2 and 4");
  await expect(page.getByTestId("digit-hint")).toHaveCount(0);
  await expect(page.getByTestId("digit-hint-unavailable")).toContainText("not available");
  await expect(page.getByTestId("digit-shade-tool")).toHaveCount(0);

  await page.getByTestId("check").click();
  await expect(checkVerdict(page)).toHaveAttribute("data-verdict", "warn");
  await enterDigits(page, EVEN_ANSWER, EVEN_GIVEN_CELLS);
  await expect(page.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("digit-undo").click();
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);
  await page.getByTestId("digit-redo").click();
  await expect(page.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });
});

test("a player marks independent shading with the shade tool, which persists and is checked", async ({ page }) => {
  await setMode(page, "Design");
  await pasteGrid(page, EVEN_GIVENS);
  await editRuns(page, { "row-2": "1 1", "row-3": "2", "column-3": "2" }, "independent");
  await expect(page.getByTestId("digit-run-rule")).toContainText("separate answer");
  await setMode(page, "Play");
  await expect(page.getByTestId("digit-rules")).toContainText("separate answer");
  await expect(page.getByTestId("digit-shade-progress")).toHaveText("0 of 16 cells marked shaded or clear");

  // Digits alone do not finish the puzzle.
  await enterDigits(page, EVEN_ANSWER, EVEN_GIVEN_CELLS);
  await page.getByTestId("check").click();
  await expect(checkVerdict(page)).toHaveAttribute("data-verdict", "warn");
  await expect(checkVerdict(page)).toContainText("16 cells not yet marked shaded or clear");
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);

  // The tool cycles a cell, a given included, through shaded, clear and undecided, keeping digits.
  await page.getByTestId("digit-shade-tool").click();
  await expect(page.getByTestId("digit-shade-tool")).toHaveAttribute("aria-pressed", "true");
  await cell(page, 0).click();
  await expect(cell(page, 0)).toHaveAttribute("data-shade", "shaded");
  await cell(page, 0).click();
  await expect(cell(page, 0)).toHaveAttribute("data-shade", "clear");
  await cell(page, 0).click();
  await expect(cell(page, 0)).toHaveAttribute("data-shade", "undecided");
  await expect(cell(page, 0)).toContainText("1");
  await page.getByTestId("digit-undo").click();
  await expect(cell(page, 0)).toHaveAttribute("data-shade", "clear");

  // Space on the selected cell marks it too.
  await cell(page, 1).click();
  await expect(cell(page, 1)).toHaveAttribute("data-shade", "shaded");
  await page.keyboard.press(" ");
  await expect(cell(page, 1)).toHaveAttribute("data-shade", "clear");

  for (let id = 2; id < 16; id += 1) {
    await cell(page, id).click();
    if (!INDEPENDENT_SHADED.has(id)) await cell(page, id).click();
  }
  await expect(page.getByTestId("digit-shade-progress")).toHaveText("16 of 16 cells marked shaded or clear");
  await expect(page.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });

  // The marks survive a reload.
  await page.reload();
  // The page may reopen either family; the digit draft is kept either way.
  await expect(page.getByTestId("switch-to-digits").or(page.getByTestId("digit-board")).first()).toBeVisible();
  if (await page.getByTestId("switch-to-digits").isVisible()) await page.getByTestId("switch-to-digits").click();
  await expect(cell(page, 9)).toHaveAttribute("data-shade", "shaded");
  await expect(cell(page, 8)).toHaveAttribute("data-shade", "clear");
  await expect(cell(page, 5)).toContainText("3");
});

test("analysis compares answers that differ only in shading", async ({ page }) => {
  await setMode(page, "Design");
  await pasteGrid(page, EVEN_ANSWER);
  await editRuns(page, { "row-2": "1 1" }, "independent");
  await analyze(page, "multiple");
  await expect(page.getByTestId("differences")).toContainText(/shaded|clear/u);
  const rows = page.getByTestId("differences").locator("tbody tr");
  const first = await rows.first().locator("td").allTextContents();
  // The digits match; only the shading differs.
  expect(first[0]!.replace(/\D/gu, "")).toBe(first[1]!.replace(/\D/gu, ""));
  expect(first[0]).not.toBe(first[1]);
});
