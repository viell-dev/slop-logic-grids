import { expect, test, type Locator, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

// Custom digit groups on the board and in the group key: how groups are drawn and named, peer
// highlighting, inspecting with I and the key, and that drawings leave digits, notes and cells
// usable. The editor, undo and file workflow have their own specs.

const example = (name: string): string => fileURLToPath(new URL(`../examples/${name}.logic-grid.json`, import.meta.url));
// Analysis draws answer boards with the same cell IDs, so look only at the main board.
const frame = (page: Page): Locator => page.locator("#digit-board-frame");
const board = (page: Page): Locator => frame(page).getByTestId("digit-board");
const cell = (page: Page, id: number): Locator => frame(page).getByTestId(`digit-cell-${id}`);
const key = (page: Page): Locator => page.getByTestId("digit-group-key");
const entry = (page: Page, index: number): Locator => key(page).locator(`[data-testid="digit-group-entry"][data-index="${index}"]`);
const drawings = (page: Page): Locator => frame(page).locator(".digit-group");

async function setMode(page: Page, mode: "Design" | "Play"): Promise<void> {
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: mode }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-mode", mode.toLowerCase());
}

async function openFile(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }, mode: "Design" | "Play" = "Play"): Promise<void> {
  await page.goto("./");
  await page.getByTestId("switch-to-digits").click();
  await expect(board(page)).toBeVisible();
  await page.getByTestId("file-input").setInputFiles(file);
  await setMode(page, mode);
}

/** A 9×9 puzzle with the maximum 64 groups: every row pair, column pair and a spread of others. */
function densePuzzle(): { name: string; mimeType: string; buffer: Buffer } {
  const groups: number[][] = [];
  for (let at = 0; groups.length < 64; at += 1) {
    const a = (at * 7) % 81;
    const b = (at * 13 + 5) % 81;
    const c = (at * 29 + 11) % 81;
    const cells = [...new Set([a, b, c])];
    if (cells.length >= 2) groups.push(cells);
  }
  const puzzle = { version: 12, title: "Crowded", width: 9, height: 9, givens: [], rules: { boxes: { width: 3, height: 3 }, groups } };
  return { name: "crowded.logic-grid.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(puzzle)) };
}

test("both diagonals are drawn as lines, named on every cell and listed in the key", async ({ page }) => {
  await openFile(page, example("crossing-nine"));
  await expect(board(page)).toHaveAccessibleName("Sudoku grid, 9 columns by 9 rows, 2 custom groups");
  await expect(drawings(page)).toHaveCount(2);
  await expect(frame(page).locator(".digit-group--line")).toHaveCount(2);
  await expect(cell(page, 40)).toHaveAccessibleName(/^Cell E5: .*, in groups 1 and 2$/);
  await expect(cell(page, 0)).toHaveAccessibleName(/^Cell A1: .*, in group 1$/);
  await expect(cell(page, 1)).toHaveAccessibleName(/^Cell B1: [^,]*(, given)?$/);

  await expect(key(page).getByTestId("digit-group-entry")).toHaveCount(2);
  await expect(entry(page, 0)).toContainText("Diagonal A1 to I9");
  await expect(entry(page, 1)).toContainText("Diagonal I1 to A9");
  await expect(entry(page, 0).getByTestId("show-digit-group")).toHaveAccessibleName("Show group 1");
  await expect(entry(page, 0).getByTestId("edit-digit-group")).toHaveCount(0);
});

test("selecting the intersection highlights both diagonals as peers and names its groups", async ({ page }) => {
  await openFile(page, example("crossing-nine"));
  await cell(page, 40).click();
  for (const id of [0, 80, 8, 72]) await expect(cell(page, id)).toHaveClass(/is-peer/);
  await expect(cell(page, 1)).not.toHaveClass(/is-peer/);
  await expect(frame(page).locator(".digit-group.is-active")).toHaveCount(2);
  await expect(key(page).getByTestId("digit-group-selected")).toHaveText(/E5 is in groups 1 and 2/);
  await expect(entry(page, 0)).toHaveClass(/holds-selected/);

  await cell(page, 0).click();
  await expect(frame(page).locator(".digit-group.is-active")).toHaveCount(1);
  await expect(cell(page, 80)).toHaveClass(/is-peer/);
  await expect(cell(page, 44)).not.toHaveClass(/is-peer/);
  await cell(page, 1).click();
  await expect(key(page).getByTestId("digit-group-selected")).toHaveText("B1 is in no custom group.");
});

test("I and the key pick out one group without changing marks or history", async ({ page }) => {
  await openFile(page, example("crossing-nine"));
  const undo = page.getByTestId("digit-undo");
  await expect(undo).toBeDisabled();
  await cell(page, 40).click();
  await page.keyboard.press("i");
  await expect(entry(page, 0).getByTestId("show-digit-group")).toHaveAttribute("aria-pressed", "true");
  await expect(frame(page).locator(".digit-group.is-shown")).toHaveAttribute("data-group", "0");
  await expect(frame(page).locator(".digit-board__cell.is-shown")).toHaveCount(9);
  await expect(cell(page, 80)).toHaveAccessibleName(/in group 1, shown$/);
  await expect(cell(page, 40)).toBeFocused();

  await page.keyboard.press("I");
  await expect(frame(page).locator(".digit-group.is-shown")).toHaveAttribute("data-group", "1");
  await expect(frame(page).locator(".digit-group.is-muted")).toHaveCount(1);

  // The key's shortcut to the selected cell's groups, then Back to board.
  await key(page).locator('[data-testid="digit-group-jump"][data-index="0"]').click();
  await expect(entry(page, 0)).toHaveClass(/is-lit/);
  await expect(entry(page, 0).getByTestId("show-digit-group")).toBeFocused();
  await entry(page, 0).getByTestId("digit-group-entry-to-board").click();
  await expect(cell(page, 40)).toBeFocused();

  await entry(page, 0).getByTestId("show-digit-group").click();
  await expect(frame(page).locator(".digit-group.is-shown")).toHaveCount(0);
  await expect(frame(page).locator(".digit-board__cell.is-shown")).toHaveCount(0);
  await entry(page, 1).getByTestId("show-digit-group").focus();
  await page.keyboard.press("Escape");
  await expect(cell(page, 40)).toBeFocused();
  await expect(undo).toBeDisabled();
});

test("a repeat inside a group is flagged on entry and notes do not conflict", async ({ page }) => {
  await openFile(page, example("three-and-two"));
  await expect(drawings(page)).toHaveCount(2);
  await expect(frame(page).locator(".digit-group--outline")).toHaveCount(1);
  await expect(frame(page).locator(".digit-group--line")).toHaveCount(1);
  await cell(page, 5).click();
  await page.keyboard.press("4");
  await cell(page, 10).click();
  await page.keyboard.press("n");
  await page.keyboard.press("4");
  await expect(cell(page, 10)).toHaveAccessibleName("Cell C3: notes 4, in group 2");
  await expect(cell(page, 5)).not.toHaveClass(/is-conflict/);
  await page.keyboard.press("n");
  await page.keyboard.press("4");
  await expect(cell(page, 5)).toHaveAccessibleName("Cell B2: 4, conflict, in groups 1 and 2");
  await expect(cell(page, 10)).toHaveAccessibleName("Cell C3: 4, conflict, in group 2");
});

test("drawings leave digits, every note slot and every cell usable", async ({ page }) => {
  await openFile(page, example("crossing-nine"));
  // E5 sits under both diagonals and may be a given, so use A1, which the first diagonal crosses.
  const target = (await cell(page, 0).getAttribute("aria-label"))?.includes("given") ? 10 : 0;
  await cell(page, target).click();
  await page.keyboard.press("n");
  for (let digit = 1; digit <= 9; digit += 1) await page.keyboard.press(String(digit));
  const notes = cell(page, target).locator(".digit-board__note");
  await expect(notes).toHaveCount(9);
  await cell(page, target).scrollIntoViewIfNeeded();
  for (let slot = 0; slot < 9; slot += 1) {
    const box = (await notes.nth(slot).boundingBox())!;
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".digit-board__note")?.textContent ?? null, {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    });
    expect(hit).toBe(String(slot + 1));
  }
  // Points on the drawings, near corners and at the center, still reach the cells beneath.
  const cases = [40, 0, 8, 72, 80, 4];
  for (const id of cases) {
    // elementFromPoint only sees the viewport.
    await cell(page, id).scrollIntoViewIfNeeded();
    const box = (await cell(page, id).boundingBox())!;
    for (const [fx, fy] of [
      [0.5, 0.5],
      [0.1, 0.1],
      [0.9, 0.9],
    ] as const) {
      const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-cell]")?.getAttribute("data-cell"), {
        x: box.x + box.width * fx,
        y: box.y + box.height * fy,
      });
      expect(hit).toBe(String(id));
    }
  }
  await cell(page, 72).click({ position: { x: 3, y: 3 } });
  await expect(cell(page, 72)).toHaveAttribute("aria-selected", "true");
});

test("design mode offers editing from the key and I on the board", async ({ page }) => {
  await openFile(page, example("four-hooks"), "Design");
  await expect(drawings(page)).toHaveCount(4);
  await expect(frame(page).locator(".digit-group--outline")).toHaveCount(4);
  await expect(entry(page, 0).getByTestId("edit-digit-group")).toHaveAccessibleName("Edit group 1");
  await expect(entry(page, 3).getByTestId("remove-digit-group")).toHaveAccessibleName("Remove group 4");
  await expect(entry(page, 0)).toContainText("A1, B1, C1, A2");
  await cell(page, 5).click();
  await page.keyboard.press("i");
  await expect(entry(page, 1).getByTestId("show-digit-group")).toHaveAttribute("aria-pressed", "true");
  // Group members are peers here too, beyond the row and column.
  await expect(cell(page, 3)).toHaveClass(/is-peer/);
});

test("a version 11 puzzle has no group drawings or key in Play", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("switch-to-digits").click();
  await expect(board(page)).toHaveAccessibleName("Sudoku grid, 9 columns by 9 rows");
  await expect(frame(page).getByTestId("digit-board-groups")).toHaveCount(0);
  await expect(key(page)).toHaveCount(0);
  await cell(page, 0).click();
  await page.keyboard.press("i");
  await expect(cell(page, 0)).toHaveAccessibleName("Cell A1: empty");
});

test("64 groups recede until one is selected or shown", async ({ page }) => {
  await openFile(page, densePuzzle());
  await expect(drawings(page)).toHaveCount(64);
  await expect(board(page)).toHaveClass(/has-many-groups/);
  await expect(key(page).getByTestId("digit-group-entry")).toHaveCount(64);
  // The shell starts with A1 selected, so look at a drawing that does not hold it.
  const faded = await frame(page).locator(".digit-group:not(.is-active)").first().evaluate((path) => Number(getComputedStyle(path).opacity));
  expect(faded).toBeLessThan(1);
  await cell(page, 0).click();
  const active = frame(page).locator(".digit-group.is-active");
  await expect(active.first()).toBeVisible();
  expect(await active.first().evaluate((path) => Number(getComputedStyle(path).opacity))).toBe(1);
  await page.keyboard.press("i");
  await expect(frame(page).locator(".digit-group.is-shown")).toHaveCount(1);
  await expect(frame(page).locator(".digit-group.is-muted")).toHaveCount(63);
});
