import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

// The Sudoku app shell: first use, play with checking and undo, design with givens, pasting,
// analysis and boxes, drafts and files. Board drawing and keys have their own spec.

const MORNING_ANSWER = "364791258782356149951482637519627483237814965648935712173248596496573821825169374";
const MORNING_GIVENS = new Set([
  1, 2, 5, 6, 12, 13, 18, 19, 21, 22, 23, 24, 25, 26, 28, 31, 35, 36, 37, 38, 42, 43, 44, 45, 49, 52, 54, 55, 56, 57, 58,
  59, 61, 62, 67, 68, 74, 75, 78, 79,
]);

// Analysis draws answer boards with the same cell IDs, so look only at the main board.
const cell = (page: Page, id: number): Locator => page.locator("#digit-board-frame").getByTestId(`digit-cell-${id}`);
const checkStatus = (page: Page): Locator => page.getByTestId("check-status");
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

async function type(page: Page, id: number, key: string): Promise<void> {
  await cell(page, id).click();
  await page.keyboard.press(key);
}

async function analyze(page: Page, verdict: "unique" | "multiple" | "none" | "inconclusive"): Promise<void> {
  await page.getByTestId("analyze").click();
  await expect(analysisVerdict(page)).toHaveAttribute("data-verdict", verdict, { timeout: 20_000 });
}

async function pasteGrid(page: Page, text: string): Promise<void> {
  await page.getByTestId("digit-paste").fill(text);
  await page.getByTestId("digit-paste-apply").click();
}

async function openData(page: Page, puzzle: unknown): Promise<void> {
  await page.getByTestId("file-input").setInputFiles({
    name: "puzzle.logic-grid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(puzzle)),
  });
}

test.beforeEach(async ({ page }) => {
  await openSudoku(page);
});

test("a fresh player completes Morning squares and sees it solved", async ({ page }) => {
  await expect(page.locator(".app")).toHaveAttribute("data-mode", "play");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Morning squares");
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);

  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("41 cells still empty");

  const empty = [...MORNING_ANSWER].map((digit, id) => ({ id, digit })).filter(({ id }) => !MORNING_GIVENS.has(id));
  for (const { id, digit } of empty.slice(0, -1)) await type(page, id, digit);
  await expect(page.getByTestId("digit-progress")).toHaveText("80 of 81 cells filled");
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);

  // The last cell is the end of row 9.
  await type(page, 80, "4");
  await expect(page.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });
  await expect(checkStatus(page)).toContainText("Solved!");

  await page.getByTestId("digit-undo").click();
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);
  await expect(cell(page, 80)).toHaveAccessibleName("Cell I9: empty");
  await page.keyboard.press("Control+Shift+Z");
  await expect(page.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });
});

test("play warns about repeats, explains checks, keeps givens and undoes a reset", async ({ page }) => {
  await type(page, 0, "6");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 6, conflict");
  await expect(page.getByTestId("digit-conflicts")).toContainText("Row 1 has two 6s (A1, B1).");
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Some digits repeat.");

  await type(page, 1, "3");
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: 6, given, conflict");
  await expect(page.getByTestId("announcer")).toContainText("given");

  await cell(page, 3).click();
  await page.keyboard.press("n");
  await page.keyboard.press("7");
  await page.keyboard.press("9");
  await expect(cell(page, 3)).toHaveAccessibleName("Cell D1: notes 7 9");
  await page.keyboard.press("n");

  await page.getByTestId("digit-reset").click();
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: empty");
  await expect(cell(page, 3)).toHaveAccessibleName("Cell D1: empty");
  await expect(page.getByTestId("digit-undo")).toHaveAccessibleName("Undo: Clear every entry and note");
  await page.getByTestId("digit-undo").click();
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 6, conflict");
  await expect(cell(page, 3)).toHaveAccessibleName("Cell D1: notes 7 9");

  // The draft survives a reload with entries, notes and mode.
  await page.reload();
  await expect(cell(page, 3)).toHaveAccessibleName("Cell D1: notes 7 9");
  await expect(page.locator(".app")).toHaveAttribute("data-mode", "play");
});

test("design edits are analyzed, explained and undone one at a time", async ({ page }) => {
  await setMode(page, "Design");
  await analyze(page, "unique");

  // Remove C1 for two answers that differ at named cells.
  await type(page, 2, "Delete");
  await expect(analysisVerdict(page)).toHaveAttribute("data-verdict", "outdated");
  await analyze(page, "multiple");
  await expect(page.getByTestId("differences").locator("tbody tr")).toHaveCount(12);
  await expect(page.getByTestId("differences")).toContainText("C1");
  await page.getByTestId("digit-undo").click();
  await expect(cell(page, 2)).toHaveAccessibleName("Cell C1: 4");

  // F1 as 7 clashes with nothing directly but leaves no answer.
  await type(page, 5, "7");
  await expect(page.getByTestId("digit-design-conflicts")).toHaveCount(0);
  await analyze(page, "none");
  await page.keyboard.press("Control+z");
  await expect(cell(page, 5)).toHaveAccessibleName("Cell F1: 1");

  // A1 as 6 is an immediate duplicate, explained in Design.
  await type(page, 0, "6");
  await expect(page.getByTestId("digit-design-conflicts")).toContainText("Row 1 has two 6s (A1, B1).");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 6, conflict");
  await page.getByTestId("digit-undo").click();
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: empty");
  await analyze(page, "unique");
});

test("pasting and new boards are undoable and bad text keeps the design", async ({ page }) => {
  await setMode(page, "Design");
  await page.getByTestId("digit-title").fill("Corner test");

  await pasteGrid(page, "12x4");
  await expect(page.getByTestId("digit-paste-error")).toContainText("“x” is not a digit");
  await pasteGrid(page, "1234");
  await expect(page.getByTestId("digit-paste-error")).toContainText("Found 4 cells");
  await expect(page.getByRole("gridcell")).toHaveCount(81);

  await pasteGrid(page, ".2..\n.41.\n.12.\n..4.");
  await expect(page.getByRole("gridcell")).toHaveCount(16);
  await expect(page.getByTestId("digit-title")).toHaveValue("Corner test");
  await analyze(page, "unique");
  await page.getByTestId("digit-boxes").uncheck();
  await analyze(page, "multiple");
  await page.getByTestId("digit-boxes").check();

  await page.getByTestId("digit-blank-9").click();
  await expect(page.getByRole("gridcell")).toHaveCount(81);
  await expect(page.getByRole("gridcell", { name: /: empty$/ })).toHaveCount(81);
  await page.getByTestId("digit-undo").click();
  await expect(page.getByRole("gridcell")).toHaveCount(16);
  await page.getByTestId("digit-undo").click();
  await page.getByTestId("digit-undo").click();
  await page.getByTestId("digit-undo").click();
  await expect(page.getByRole("gridcell")).toHaveCount(81);
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: 6");

  await page.getByTestId("digit-blank-4").click();
  await page.getByTestId("digit-example").click();
  await expect(page.getByTestId("digit-title")).toHaveValue("Morning squares");
});

test("saved files hold only the design and opened grids start unsolved", async ({ page }, testInfo) => {
  await type(page, 0, "3");
  const downloading = page.waitForEvent("download");
  await page.getByTestId("export").click();
  const download = await downloading;
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  const json = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
  expect(Object.keys(json).sort()).toEqual(["givens", "height", "rules", "title", "version", "width"]);
  expect(json.version).toBe(11);
  expect((json.givens as unknown[]).length).toBe(40);

  // A complete file is not marked solved until the player edits or checks.
  const answer = "1234341241232341";
  await openData(page, {
    version: 11,
    title: "Already full",
    width: 4,
    height: 4,
    givens: [...answer].map((digit, id) => [id, Number(digit)]),
    rules: { boxes: { width: 2, height: 2 } },
  });
  await expect(page.getByTestId("notice-info")).toContainText("Opened");
  await expect(page.getByRole("gridcell")).toHaveCount(16);
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Solved!", { timeout: 20_000 });

  // The import is one undo away in Design, and the earlier entry comes back with it.
  await setMode(page, "Design");
  await page.getByTestId("digit-undo").click();
  await setMode(page, "Play");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 3");

  // A bad file keeps the draft.
  await openData(page, { version: 11, title: "Bad", width: 5 });
  await expect(page.getByTestId("notice-error")).toContainText("Your current puzzle is unchanged");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 3");
});

for (const viewport of [
  { width: 360, height: 820 },
  { width: 1280, height: 820 },
]) {
  test.describe(`at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport });

    test("both modes fit without horizontal scrolling", async ({ page }) => {
      for (const mode of ["Play", "Design"] as const) {
        await setMode(page, mode);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        const box = (await page.getByTestId("digit-board").boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      }
      if (viewport.width > 1000) {
        const board = (await page.getByTestId("digit-board").boundingBox())!;
        const panel = (await page.getByTestId("analyze").boundingBox())!;
        expect(panel.x).toBeGreaterThan(board.x + board.width);
      }
    });
  });
}
