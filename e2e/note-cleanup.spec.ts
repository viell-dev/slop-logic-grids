import { expect, test, type Page } from "@playwright/test";
import { exportPuzzle, openApp, openPuzzleData, readFixture, setMode } from "./helpers";

const cell = (page: Page, id: number) => page.getByTestId(`digit-cell-${id}`);
const cleanup = (page: Page) => page.getByTestId("digit-clear-peer-notes");
const notes = (page: Page) => page.getByTestId("digit-notes");
const four = {
  version: 12,
  title: "Pencil marks",
  width: 4,
  height: 4,
  givens: [],
  rules: { boxes: { width: 2, height: 2 }, groups: [] },
};

async function enter(page: Page, id: number, digits: string): Promise<void> {
  await cell(page, id).click();
  for (const digit of digits) await page.keyboard.press(digit);
}

async function pencil(page: Page, cells: number[], digits: string): Promise<void> {
  await notes(page).click();
  for (const id of cells) await enter(page, id, digits);
  await notes(page).click();
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("one entry clears matching notes in the row, column and box, with one Undo and one Redo", async ({ page }) => {
  await openPuzzleData(page, four);
  await expect(cleanup(page)).toBeChecked();
  await expect(cleanup(page)).toHaveAccessibleDescription(/row, column, or box/);
  const peers = [3, 12, 5];
  await pencil(page, [0, ...peers, 10], "23");
  await enter(page, 0, "2");
  for (const id of peers) await expect(cell(page, id)).toHaveAccessibleName(/notes 3$/);
  await expect(cell(page, 10)).toHaveAccessibleName("Cell C3: notes 2 3");
  await page.getByTestId("digit-undo").click();
  for (const id of [0, ...peers, 10]) await expect(cell(page, id)).toHaveAccessibleName(/notes 2 3$/);
  await cleanup(page).uncheck();
  await page.getByTestId("digit-redo").click();
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 2");
  for (const id of peers) await expect(cell(page, id)).toHaveAccessibleName(/notes 3$/);
  await enter(page, 0, "3");
  await expect(cell(page, 5)).toHaveAccessibleName("Cell B2: notes 3");
  await cleanup(page).check();
  await enter(page, 0, "0");
  await expect(cell(page, 5)).toHaveAccessibleName("Cell B2: notes 3");
  await enter(page, 0, "3");
  await expect(cell(page, 5)).toHaveAccessibleName("Cell B2: empty");
});

test("only direct no-repeat groups count, even when two groups overlap", async ({ page }) => {
  const groups = [[0, 10], [0, 11, 14], [10, 15]];
  await openPuzzleData(page, { ...four, rules: { boxes: null, groups } });
  await expect(cleanup(page)).toHaveAccessibleDescription(/row, column, or custom group/);
  await pencil(page, [5, 10, 11, 14, 15], "2");
  await enter(page, 0, "2");
  for (const id of [10, 11, 14]) await expect(cell(page, id)).toHaveAccessibleName(/: empty,/);
  // B2 shares a disabled box. D4 only belongs to a group with C3.
  await expect(cell(page, 5)).toHaveAccessibleName("Cell B2: notes 2");
  await expect(cell(page, 15)).toHaveAccessibleName(/notes 2,/);
});

test("a hint follows the preference and Undo brings all the notes back", async ({ page }) => {
  await openPuzzleData(page, { ...four, givens: [[0, 1], [1, 2], [2, 3]] });
  await pencil(page, [3, 7, 12], "24");
  await page.getByTestId("digit-hint").click();
  await expect(cell(page, 3)).toHaveAccessibleName("Cell D1: 4");
  await expect(cell(page, 7)).toHaveAccessibleName("Cell D2: notes 2");
  await expect(cell(page, 12)).toHaveAccessibleName("Cell A4: notes 2 4");
  await page.getByTestId("digit-undo").click();
  for (const id of [3, 7, 12]) await expect(cell(page, id)).toHaveAccessibleName(/notes 2 4$/);
  await cleanup(page).uncheck();
  await page.getByTestId("digit-hint").click();
  await expect(cell(page, 3)).toHaveAccessibleName("Cell D1: 4");
  await expect(cell(page, 7)).toHaveAccessibleName("Cell D2: notes 2 4");
});

test("cleanup is a player preference across puzzles, separate from the draft and file", async ({ page }, info) => {
  await openPuzzleData(page, four);
  await cleanup(page).uncheck();
  await expect(page.getByTestId("digit-undo")).toBeDisabled();
  await pencil(page, [1], "2");
  await enter(page, 0, "2");
  await page.reload();
  await expect(cleanup(page)).not.toBeChecked();
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: notes 2");
  await setMode(page, "Design");
  await expect(cleanup(page)).toHaveCount(0);
  const { json } = await exportPuzzle(page, info);
  expect(json).toEqual(four);
  const prime = readFixture("../examples/prime-time.logic-grid.json");
  await openPuzzleData(page, prime);
  await expect(cleanup(page)).not.toBeChecked();
  await pencil(page, [2, 23], "25");
  await enter(page, 1, "2");
  await expect(cell(page, 2)).toHaveAccessibleName(/notes 2 5/);
  await cleanup(page).check();
  await expect(cell(page, 2)).toHaveAccessibleName(/notes 2 5/);
  await enter(page, 1, "5");
  await expect(cell(page, 2)).toHaveAccessibleName(/notes 2(,|$)/);
  await expect(cell(page, 23)).toHaveAccessibleName(/notes 2 5/);
  await expect(cell(page, 1)).toHaveAttribute("data-shade", "shaded");
});

test("the switch still works for this session when browser storage is blocked", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Storage blocked in test", "SecurityError"); },
    });
  });
  await page.reload();
  await openPuzzleData(page, four);
  await expect(cleanup(page)).toBeChecked();
  await pencil(page, [1], "23");
  await cleanup(page).uncheck();
  await enter(page, 0, "2");
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: notes 2 3");
  await cleanup(page).check();
  await enter(page, 0, "3");
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: notes 2");
});

test("Prime time lets a player pencil a pair across a row, enter a prime and undo the cleanup", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPuzzleData(page, readFixture("../examples/prime-time.logic-grid.json"));
  await page.getByTestId("notice-info").getByRole("button", { name: "Dismiss" }).click();
  await cell(page, 1).click();
  const top = await cell(page, 1).evaluate((el) => el.getBoundingClientRect().top + scrollY);
  await page.keyboard.press("n");
  await expect(page.getByTestId("digit-add-cells")).toBeInViewport({ ratio: 1 });
  expect(await cell(page, 1).evaluate((el) => el.getBoundingClientRect().top + scrollY)).toBe(top);
  // Extend B1 through E1, skipping the given at D1.
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByTestId("digit-note-count")).toHaveText("3 selected");
  for (const digit of [2, 7]) await page.getByTestId(`digit-key-${digit}`).click();
  const undo = page.getByTestId("digit-undo");
  await expect(undo).toHaveAccessibleName("Undo: Add note 7 to 3 cells");
  await notes(page).click();
  await enter(page, 1, "2");
  await expect(cell(page, 1)).toHaveAttribute("data-shade", "shaded");
  for (const id of [2, 4]) await expect(cell(page, id)).toHaveAccessibleName(/notes 7(,|$)/);
  await undo.click();
  for (const id of [1, 2, 4]) {
    await expect(cell(page, id)).toHaveAccessibleName(/notes 2 7(,|$)/);
    await expect(cell(page, id)).toHaveAttribute("data-shade", "undecided");
  }
});

test("independent shades survive cleanup and the two selection tools take turns", async ({ page }) => {
  const lines = [null, null, null, null];
  const shading = { rows: lines, columns: lines, digits: null };
  await openPuzzleData(page, { ...four, version: 13, rules: { ...four.rules, shading } });
  const shade = page.getByTestId("digit-shade-tool");
  await shade.click();
  await cell(page, 1).click();
  await expect(cell(page, 1)).toHaveAttribute("data-shade", "shaded");
  await notes(page).click();
  await expect(shade).toHaveAttribute("aria-pressed", "false");
  await enter(page, 1, "2");
  await page.keyboard.press("s");
  await expect(notes(page)).toHaveAttribute("aria-pressed", "false");
  await expect(shade).toHaveAttribute("aria-pressed", "true");
  await shade.click();
  await enter(page, 0, "2");
  await expect(cell(page, 1)).toHaveAccessibleName(/empty, shaded/);
  await page.getByTestId("digit-undo").click();
  await expect(cell(page, 1)).toHaveAccessibleName(/notes 2, shaded/);
});
