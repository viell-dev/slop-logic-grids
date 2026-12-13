import { expect, test, type Locator, type Page } from "@playwright/test";

// Sudoku hints from a player's point of view: one explained step per press, placed like an entry
// and taken back with one Undo, with clear messages when nothing can be placed. Races with late
// engine replies have their own spec.

const MORNING_ANSWER = "364791258782356149951482637519627483237814965648935712173248596496573821825169374";

const cell = (page: Page, id: number): Locator => page.locator("#digit-board-frame").getByTestId(`digit-cell-${id}`);
const hintButton = (page: Page): Locator => page.getByTestId("digit-hint");
const hintStatus = (page: Page): Locator => page.getByTestId("digit-hint-status");
const hintResult = (page: Page): Locator => hintStatus(page).locator("[data-hint]");
const progress = (page: Page): Locator => page.getByTestId("digit-progress");
const undoButton = (page: Page): Locator => page.getByTestId("digit-undo");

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

interface DigitFile {
  version: 11 | 12;
  title: string;
  givens: [number, number][];
  boxes: boolean;
  groups?: number[][];
}

async function openGrid(page: Page, file: DigitFile): Promise<void> {
  const boxes = file.boxes ? { width: 2, height: 2 } : null;
  const puzzle = {
    version: file.version,
    title: file.title,
    width: 4,
    height: 4,
    givens: file.givens,
    rules: file.version === 12 ? { boxes, groups: file.groups ?? [] } : { boxes },
  };
  await page.getByTestId("file-input").setInputFiles({
    name: "puzzle.logic-grid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(puzzle)),
  });
  await expect(page.getByTestId("notice-info")).toContainText(`Opened “${file.title}”`);
  await expect(page.getByRole("gridcell")).toHaveCount(16);
}

/** Reads a 4 × 4 string row by row, with dots for empty cells, as the issue writes examples. */
const givensOf = (text: string): [number, number][] =>
  [...text].flatMap((char, id) => (char === "." ? [] : [[id, Number(char)] as [number, number]]));

async function expectPlaced(page: Page, id: number, digit: number, name: string, technique: string, notesOn = false): Promise<void> {
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");
  await expect(hintResult(page)).toHaveAttribute("data-cell", String(id));
  await expect(hintResult(page)).toHaveAttribute("data-digit", String(digit));
  await expect(hintResult(page)).toHaveAttribute("data-technique", technique);
  await expect(hintStatus(page)).toContainText(`${digit} goes in ${name}.`);
  await expect(page.getByTestId("digit-hint-reason")).not.toBeEmpty();
  // Cells in custom groups add the groups after the value.
  await expect(cell(page, id)).toHaveAccessibleName(new RegExp(`^Cell ${name}: ${digit}(, in group|$)`));
  // The hint always moves the keyboard cursor. In Notes only empty cells can be selected.
  await expect(cell(page, id)).toHaveAttribute("tabindex", "0");
  await expect(cell(page, id)).toHaveAttribute("aria-selected", notesOn ? "false" : "true");
  await expect(cell(page, id)).toHaveClass(/is-hinted/);
}

async function expectNoHint(page: Page, reason: string): Promise<void> {
  await expect(hintResult(page)).toHaveAttribute("data-hint", "none", { timeout: 20_000 });
  await expect(hintResult(page)).toHaveAttribute("data-reason", reason);
  await expect(hintStatus(page)).toContainText("The board was not changed.");
  await expect(page.getByTestId("digit-hint-reason")).not.toBeEmpty();
}

test.beforeEach(async ({ page }) => {
  await openSudoku(page);
});

test("Hint sits beside Check, works from the keyboard and is one undoable entry", async ({ page }) => {
  await expect(hintButton(page)).toBeVisible();
  await expect(hintButton(page)).toHaveAccessibleName("Hint");
  await expect(hintButton(page)).toHaveAccessibleDescription(/fills one cell and explains why/);
  const check = (await page.getByTestId("check").boundingBox())!;
  const hint = (await hintButton(page).boundingBox())!;
  expect(Math.abs(hint.y - check.y)).toBeLessThan(check.height * 2 + 16);
  await expect(hintStatus(page)).toHaveAttribute("role", "status");
  await expect(hintStatus(page)).toBeEmpty();

  await hintButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(progress(page)).toHaveText("41 of 81 cells filled");
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");
  const id = Number(await hintResult(page).getAttribute("data-cell"));
  const digit = Number(MORNING_ANSWER[id]);
  const name = `${String.fromCharCode(65 + (id % 9))}${Math.floor(id / 9) + 1}`;
  await expectPlaced(page, id, digit, name, "naked-single");
  await expect(hintButton(page)).toBeFocused();
  await expect(undoButton(page)).toHaveAccessibleName(`Undo: Hint: enter ${digit} at ${name}`);

  // Space works too, and each press is one more step.
  await page.keyboard.press("Space");
  await expect(progress(page)).toHaveText("42 of 81 cells filled");
  await undoButton(page).click();
  await expect(progress(page)).toHaveText("41 of 81 cells filled");
  await expect(page.getByTestId("announcer")).toContainText("Undid: Hint: enter");
  await expect(hintStatus(page)).toBeEmpty();

  // The entry is a normal draft entry and survives a reload; the explanation does not.
  await page.reload();
  await expect(cell(page, id)).toHaveAccessibleName(`Cell ${name}: ${digit}`);
  await expect(progress(page)).toHaveText("41 of 81 cells filled");
  await expect(hintStatus(page)).toBeEmpty();
});

test("the issue's 4 × 4 examples each give the expected step or say why not", async ({ page }) => {
  // 1. D1 is the only digit left in row 1.
  await openGrid(page, { version: 11, title: "Example 1", givens: givensOf("123............."), boxes: true });
  await hintButton(page).click();
  await expectPlaced(page, 3, 4, "D1", "naked-single");

  // 2. With no boxes, the group A1, C2, B3 leaves only 3 for B3.
  await openGrid(page, { version: 12, title: "Example 2", givens: givensOf("12......4......."), boxes: false, groups: [[0, 6, 9]] });
  await hintButton(page).click();
  await expectPlaced(page, 9, 3, "B3", "naked-single");
  // Without the group nothing is forced, and nothing is placed or added to history.
  await openGrid(page, { version: 11, title: "Example 2 without the group", givens: givensOf("12......4......."), boxes: false });
  await hintButton(page).click();
  await expectNoHint(page, "stuck");
  await expect(progress(page)).toHaveText("3 of 16 cells filled");
  await expect(undoButton(page)).toBeDisabled();

  // 3. Only D4 can hold 3 on the diagonal; a shortened diagonal forces nothing.
  await openGrid(page, { version: 12, title: "Example 3", givens: givensOf("..3.3..........."), boxes: true, groups: [[0, 5, 10, 15]] });
  await hintButton(page).click();
  await expectPlaced(page, 15, 3, "D4", "hidden-single");
  await openGrid(page, { version: 12, title: "Example 3 shortened", givens: givensOf("..3.3..........."), boxes: true, groups: [[0, 5, 15]] });
  await hintButton(page).click();
  await expectNoHint(page, "stuck");
  await expect(progress(page)).toHaveText("2 of 16 cells filled");

  // 4. No single: a short proof by contradiction places one forced digit, explained step by step.
  await openGrid(page, { version: 11, title: "Example 4", givens: givensOf(".23.3...2.4....."), boxes: true });
  await hintButton(page).click();
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed", { timeout: 20_000 });
  await expect(hintResult(page)).toHaveAttribute("data-technique", "contradiction");
  await expect(progress(page)).toHaveText("6 of 16 cells filled");
  const id = Number(await hintResult(page).getAttribute("data-cell"));
  await expect(cell(page, id)).toHaveAttribute("aria-selected", "true");
  await undoButton(page).click();
  await expect(progress(page)).toHaveText("5 of 16 cells filled");
  await expect(undoButton(page)).toBeDisabled();
});

test("repeated hints solve Morning squares one cell at a time and the last step stays explained", async ({ page }) => {
  test.setTimeout(120_000);
  await expect(progress(page)).toHaveText("40 of 81 cells filled");
  for (let filled = 41; filled <= 81; filled += 1) {
    await hintButton(page).click();
    await expect(progress(page)).toHaveText(`${filled} of 81 cells filled`, { timeout: 20_000 });
    await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");
    const id = Number(await hintResult(page).getAttribute("data-cell"));
    await expect(hintResult(page)).toHaveAttribute("data-digit", MORNING_ANSWER[id]!);
  }
  await expect(page.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("check-status")).toContainText("Solved!");
  // The step that finished the grid still says why.
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");
  await expect(page.getByTestId("digit-hint-reason")).not.toBeEmpty();

  const values = await page
    .locator("#digit-board-frame [role=gridcell]")
    .evaluateAll((cells) => cells.map((element) => /: (\d)/.exec(element.getAttribute("aria-label") ?? "")?.[1] ?? "."));
  expect(values.join("")).toBe(MORNING_ANSWER);

  // A full grid gets no hint and no history step.
  const undoLabel = await undoButton(page).getAttribute("aria-label");
  await hintButton(page).click();
  await expectNoHint(page, "complete");
  await expect(undoButton(page)).toHaveAttribute("aria-label", undoLabel!);

  // Undoing the last step takes back exactly one cell and the solved state.
  await undoButton(page).click();
  await expect(progress(page)).toHaveText("80 of 81 cells filled");
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);
  await expect(hintStatus(page)).toBeEmpty();
});

test("hints ignore notes and Notes mode, and one Undo brings replaced notes back", async ({ page }) => {
  await openGrid(page, { version: 11, title: "Example 1", givens: givensOf("123............."), boxes: true });
  // Notes that leave out the answer, on the cell the hint will fill and elsewhere.
  await cell(page, 3).click();
  await page.keyboard.press("n");
  await page.keyboard.press("2");
  await page.keyboard.press("3");
  await expect(cell(page, 3)).toHaveAccessibleName("Cell D1: notes 2 3");
  await type(page, 7, "1");
  await expect(cell(page, 7)).toHaveAccessibleName("Cell D2: notes 1");
  await cell(page, 12).click();
  await expect(page.getByTestId("digit-instructions")).toContainText("Notes:");

  await hintButton(page).click();
  await expectPlaced(page, 3, 4, "D1", "naked-single", true);
  // Notes stays on, with no cells selected. The unrelated note is untouched.
  await expect(page.getByTestId("digit-note-count")).toHaveText("0 selected");
  await expect(page.getByTestId("digit-instructions")).toContainText("Notes:");
  await expect(cell(page, 7)).toHaveAccessibleName("Cell D2: notes 1");

  await undoButton(page).click();
  await expect(cell(page, 3)).toHaveAccessibleName("Cell D1: notes 2 3");
  await page.getByTestId("digit-redo").click();
  await expect(cell(page, 3)).toHaveAccessibleName("Cell D1: 4");
  await expect(progress(page)).toHaveText("4 of 16 cells filled");
});

test("clashes, dead ends and blank grids leave the board and history untouched", async ({ page }) => {
  // A digit that repeats a given.
  await type(page, 0, "6");
  await hintButton(page).click();
  await expectNoHint(page, "conflict");
  await expect(progress(page)).toHaveText("41 of 81 cells filled");
  await expect(undoButton(page)).toHaveAccessibleName("Undo: Enter 6 at A1");

  // A wrong digit with no direct clash.
  await type(page, 0, "7");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 7");
  await expect(hintStatus(page)).toBeEmpty();
  await hintButton(page).click();
  await expectNoHint(page, "impossible");
  await expect(undoButton(page)).toHaveAccessibleName("Undo: Enter 7 at A1");
  await undoButton(page).click();
  await undoButton(page).click();
  await expect(progress(page)).toHaveText("40 of 81 cells filled");

  // A design change that leaves no answer: F1 given as 7.
  await setMode(page, "Design");
  await type(page, 5, "7");
  await setMode(page, "Play");
  await hintButton(page).click();
  await expectNoHint(page, "impossible");
  await expect(progress(page)).toHaveText("40 of 81 cells filled");
  await expect(undoButton(page)).toBeDisabled();

  // A blank grid has many answers but no forced cell.
  await setMode(page, "Design");
  await page.getByTestId("digit-blank-9").click();
  await setMode(page, "Play");
  await hintButton(page).click();
  await expectNoHint(page, "stuck");
  await expect(progress(page)).toHaveText("0 of 81 cells filled");
  await expect(page.getByRole("gridcell", { name: /: empty$/ })).toHaveCount(81);
  await expect(undoButton(page)).toBeDisabled();
});

test("the explanation clears on edits, undo, reset and mode changes but not on Check", async ({ page }) => {
  await hintButton(page).click();
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");
  const hinted = Number(await hintResult(page).getAttribute("data-cell"));

  // Checking reads the board without changing it, so the reason stays beside the verdict.
  await page.getByTestId("check").click();
  await expect(page.getByTestId("check-status")).toContainText("Not finished yet.");
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");

  // Moving around the board is not an edit either.
  await cell(page, 0).click();
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");
  await expect(cell(page, hinted)).toHaveClass(/is-hinted/);

  // The explanation may be a screen below the cell on a phone.
  await hintResult(page).getByRole("link", { name: /^Show [A-I][1-9]$/ }).click();
  await expect(cell(page, hinted)).toBeFocused();
  await expect(cell(page, hinted)).toBeInViewport();
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");
  await cell(page, 0).click();

  // An entry elsewhere clears it.
  await page.keyboard.press("3");
  await expect(hintStatus(page)).toBeEmpty();
  await expect(cell(page, hinted)).not.toHaveClass(/is-hinted/);

  await hintButton(page).click();
  await expect(progress(page)).toHaveText("43 of 81 cells filled");
  await page.getByTestId("digit-reset").click();
  await expect(hintStatus(page)).toBeEmpty();
  await expect(progress(page)).toHaveText("40 of 81 cells filled");
  await undoButton(page).click();
  await expect(progress(page)).toHaveText("43 of 81 cells filled");

  await hintButton(page).click();
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");
  await setMode(page, "Design");
  await setMode(page, "Play");
  await expect(hintStatus(page)).toBeEmpty();

  await hintButton(page).click();
  await expect(hintResult(page)).toHaveAttribute("data-hint", "placed");
  await page.getByTestId("switch-to-grid").click();
  await page.getByTestId("switch-to-digits").click();
  await expect(hintStatus(page)).toBeEmpty();
  await expect(progress(page)).toHaveText("45 of 81 cells filled");
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in the ${colorScheme} theme at phone width`, () => {
    test.use({ viewport: { width: 360, height: 760 }, colorScheme });

    test("the button and a long explanation fit without horizontal scrolling", async ({ page }) => {
      await openGrid(page, { version: 11, title: "Example 4", givens: givensOf(".23.3...2.4....."), boxes: true });
      await hintButton(page).click();
      await expect(hintResult(page)).toHaveAttribute("data-hint", "placed", { timeout: 20_000 });
      await expect(hintResult(page)).toBeInViewport();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      for (const target of [hintButton(page), hintResult(page)]) {
        const box = (await target.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(360);
      }
      // The title stands out from its background in both themes.
      const [color, background] = await hintResult(page).evaluate((element) => {
        const title = element.querySelector(".digit-hint__title")!;
        return [getComputedStyle(title).color, getComputedStyle(element).backgroundColor];
      });
      expect(color).not.toBe(background);
    });
  });
}
