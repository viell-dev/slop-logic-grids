import { expect, test, type Locator, type Page } from "@playwright/test";
import { fixturePath } from "./helpers";

// The digit board and number pad: selection, keyboard and pad entry, notes, highlighting and
// layout, on the Morning squares example that the Sudoku entry opens in Play.

const board = (page: Page): Locator => page.getByTestId("digit-board");
const cell = (page: Page, id: number): Locator => page.getByTestId(`digit-cell-${id}`);

async function openSudoku(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByTestId("switch-to-digits").click();
  await expect(board(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await openSudoku(page);
});

test("the pad counts givens and entries even in conflicts, but never notes", async ({ page }) => {
  const key = page.getByTestId("digit-key-3");
  const glyph = key.locator("span");
  const original = await glyph.evaluate((el) => getComputedStyle(el).color);
  await expect(key).toHaveAccessibleDescription("8 of 9 placed");
  await cell(page, 9).click(); // D2 already holds a given 3.
  await page.keyboard.press("n");
  await key.click();
  await expect(cell(page, 9)).toHaveAccessibleName(/notes 3/);
  await expect(key).toHaveAccessibleDescription("8 of 9 placed");
  await page.keyboard.press("n");
  await expect(glyph).toHaveCSS("color", original);
  await key.click();
  await expect(cell(page, 9)).toHaveAccessibleName(/conflict/);
  await expect(key).toHaveAccessibleDescription("9 of 9 placed");
  await expect(glyph).not.toHaveCSS("color", original);
  await expect(page.getByTestId("digit-key-4").locator("span")).toHaveCSS("color", original);
  await cell(page, 10).click();
  await key.click();
  await expect(key).toHaveAccessibleDescription("10 placed, 9 expected");
  await expect(glyph).not.toHaveCSS("color", original);
  await page.getByTestId("digit-undo").click();
  await expect(key).toHaveAccessibleDescription("9 of 9 placed");
  await page.reload();
  await expect(key).toHaveAccessibleDescription("9 of 9 placed");
  await cell(page, 9).click();
  await page.keyboard.press("Delete");
  await expect(key).toHaveAccessibleDescription("8 of 9 placed");
  await expect(glyph).toHaveCSS("color", original);
});

test("four placements dim a key on a 4×4 board and reset restores it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByTestId("file-input").setInputFiles(fixturePath("../examples/four-corners.logic-grid.json"));
  const key = page.getByTestId("digit-key-1");
  const glyph = key.locator("span");
  await expect(key).toHaveAccessibleDescription("2 of 4 placed");
  const original = await glyph.evaluate((el) => getComputedStyle(el).color);
  for (const id of [0, 15]) {
    await cell(page, id).click();
    await page.keyboard.press("1");
  }
  await expect(key).toHaveAccessibleDescription("4 of 4 placed");
  await expect(glyph).not.toHaveCSS("color", original);
  await page.getByTestId("digit-reset").click();
  await expect(glyph).toHaveCSS("color", original);
  await page.getByTestId("digit-undo").click();
  await expect(key).toHaveAccessibleDescription("4 of 4 placed");
  await page.emulateMedia({ forcedColors: "active" });
  await expect(glyph).toHaveCSS("text-decoration-line", "underline");
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: "Design" }).click();
  await expect(key).not.toHaveAttribute("aria-description");
  await expect(glyph).toHaveCSS("text-decoration-line", "none");
});

test("the example opens as a 9×9 grid with locked givens and empty cells", async ({ page }) => {
  await expect(page.getByRole("grid", { name: "Sudoku grid, 9 columns by 9 rows" })).toBeVisible();
  await expect(board(page).getByRole("row")).toHaveCount(9);
  await expect(board(page).getByRole("gridcell")).toHaveCount(81);
  await expect(board(page).getByRole("gridcell", { name: /, given$/ })).toHaveCount(40);
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: empty");
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: 6, given");
  await expect(cell(page, 1)).toHaveAttribute("aria-readonly", "true");
  await expect(cell(page, 80)).toHaveAccessibleName("Cell I9: empty");
  // One cell takes Tab focus, so the grid is a single stop in the tab order.
  await expect(board(page).locator('[tabindex="0"]')).toHaveCount(1);
});

test("a player selects, enters and erases digits with the keyboard", async ({ page }) => {
  await cell(page, 0).click();
  await expect(cell(page, 0)).toHaveAttribute("aria-selected", "true");
  await expect(cell(page, 0)).toBeFocused();

  await page.keyboard.press("3");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 3");

  await page.keyboard.press("ArrowDown");
  await expect(cell(page, 9)).toBeFocused();
  await expect(cell(page, 9)).toHaveAttribute("aria-selected", "true");
  await expect(cell(page, 0)).toHaveAttribute("aria-selected", "false");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, 11)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(cell(page, 2)).toBeFocused();

  // Givens stay fixed.
  await page.keyboard.press("9");
  await expect(cell(page, 2)).toHaveAccessibleName("Cell C1: 4, given");

  await page.keyboard.press("Home");
  await expect(cell(page, 0)).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: empty");
  await page.keyboard.press("7");
  await page.keyboard.press("Delete");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: empty");
  await page.keyboard.press("5");
  await page.keyboard.press("0");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: empty");
});

test("duplicates are marked on every clashing cell and clear when fixed", async ({ page }) => {
  await cell(page, 0).click();
  await page.keyboard.press("6");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 6, conflict");
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: 6, given, conflict");
  await expect(cell(page, 0)).toHaveClass(/is-conflict/);
  await page.keyboard.press("Delete");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: empty");
  await expect(cell(page, 1)).toHaveAccessibleName("Cell B1: 6, given");
});

test("selection highlights peers and the same digit", async ({ page }) => {
  await cell(page, 1).click();
  await expect(cell(page, 1)).toHaveClass(/is-selected/);
  await expect(cell(page, 0)).toHaveClass(/is-peer/);
  await expect(cell(page, 73)).toHaveClass(/is-peer/);
  await expect(cell(page, 20)).toHaveClass(/is-peer/);
  await expect(cell(page, 30)).not.toHaveClass(/is-peer/);
  const sixes = board(page).locator(".is-same");
  await expect(sixes.first()).toBeVisible();
  for (const element of await sixes.all()) await expect(element).toHaveAccessibleName(/: 6(,|$)/);
});

test("notes hold several digits and entering a value replaces them", async ({ page }) => {
  const notes = page.getByTestId("digit-notes");
  await cell(page, 0).click();
  await page.keyboard.press("n");
  await expect(notes).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("3");
  await page.keyboard.press("8");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: notes 3 8");
  await expect(cell(page, 0).locator(".digit-board__note")).toHaveCount(9);
  await page.keyboard.press("N");
  await expect(notes).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("3");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 3");
});

test("the number pad enters digits, erases and toggles notes", async ({ page }) => {
  for (let digit = 1; digit <= 9; digit += 1) await expect(page.getByTestId(`digit-key-${digit}`)).toBeVisible();
  await expect(page.getByTestId("digit-erase")).toBeVisible();

  await cell(page, 0).click();
  await page.getByTestId("digit-key-8").click();
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: 8");
  await expect(cell(page, 0)).toBeFocused();
  await page.getByTestId("digit-erase").click();
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: empty");

  await page.getByTestId("digit-notes").click();
  await expect(page.getByTestId("digit-notes")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("digit-key-2").click();
  await page.getByTestId("digit-key-9").click();
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: notes 2 9");
  await expect(cell(page, 0)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, 1)).toBeFocused();
});

test.describe("on a narrow phone", () => {
  test.use({ viewport: { width: 360, height: 820 } });

  test("the whole board fits and its cells stay tappable", async ({ page }) => {
    await board(page).scrollIntoViewIfNeeded();
    const box = (await board(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(box.height).toBeLessThanOrEqual(820);
    const first = (await cell(page, 0).boundingBox())!;
    expect(first.width).toBeGreaterThanOrEqual(30);
    expect(Math.abs(first.width - first.height)).toBeLessThan(1.5);
    const key = (await page.getByTestId("digit-key-9").boundingBox())!;
    expect(key.x + key.width).toBeLessThanOrEqual(360);
    expect(key.height).toBeGreaterThanOrEqual(44);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
