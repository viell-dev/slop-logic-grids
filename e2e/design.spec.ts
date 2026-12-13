import { expect, test } from "@playwright/test";
import {
  analysisStatus,
  analyze,
  board,
  cell,
  chooseTool,
  expectCell,
  expectSide,
  makeUniqueFromExample,
  openApp,
  setSideClue,
  side,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("the worked example walks through the three acceptance cases", async ({ page }) => {
  await expect(page.getByLabel("Puzzle title")).toHaveValue("Groups of three");
  await expectCell(page, "A1", "blue clue");
  await expectSide(page, "A1", "A2", "fixed open");
  await expect(analysisStatus(page)).toContainText("Find out whether");

  // Case 1: A1–A2 open gives two answers that color the board identically.
  await analyze(page, "multiple");
  const differences = page.getByTestId("differences");
  await expect(differences.locator("tbody tr")).toHaveCount(4);
  for (const place of ["Side A1–B1", "Side B1–C1", "Side A2–B2", "Side B2–C2"]) {
    await expect(differences.getByRole("rowheader", { name: place })).toBeVisible();
  }
  await expect(differences.getByRole("rowheader", { name: /^Cell/ })).toHaveCount(0);
  await expect(page.getByRole("img", { name: /^Answer 1/ })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Answer 2/ })).toBeVisible();

  // Case 2: fixing A1–B1 open leaves the unique partition A1 B1 A2 / C1 B2 C2.
  await makeUniqueFromExample(page);
  await expect(analysisStatus(page)).toContainText("The puzzle changed");
  await expect(page.getByTestId("differences")).toHaveCount(0);
  await analyze(page, "unique");
  await page.getByText("Show the answer").click();
  await expect(page.getByRole("img", { name: "The unique answer" })).toBeVisible();

  // Case 3: cutting out C2 leaves five cells, which cannot form regions of three.
  await chooseTool(page, "Cut / restore");
  await cell(page, "C2").click();
  await expectCell(page, "C2", "cut out");
  await expect(side(page, "B2", "C2")).toHaveCount(0);
  await analyze(page, "none");

  // Changing a rule and analyzing again: one region of five cells is the only answer.
  const size = page.getByRole("spinbutton", { name: "Cells per region" });
  await size.focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(size).toHaveAttribute("aria-valuenow", "5");
  await analyze(page, "unique");

  // Restoring the cell brings back its sides without the removed clues.
  await cell(page, "C2").click();
  await expectCell(page, "C2", "no clue");
  await expectSide(page, "B2", "C2", "no clue");
});

test("a blank board can be built up with clues, rules and size, with undo and redo", async ({ page }) => {
  await page.getByRole("button", { name: "Blank board" }).click();
  await expect(page.getByLabel("Puzzle title")).toHaveValue("Untitled puzzle");
  await expectCell(page, "A1", "no clue");
  await expect(page.getByRole("switch", { name: /Alternating colors/ })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: /Fixed region size/ })).not.toBeChecked();
  await analyze(page, "multiple");

  await page.getByRole("button", { name: "Increase columns" }).click();
  await expect(board(page)).toHaveAccessibleName(/4 columns by 2 rows/);
  await expect(cell(page, "D2")).toBeVisible();

  await page.getByRole("switch", { name: /Alternating colors/ }).check();
  await page.getByRole("switch", { name: /Fixed region size/ }).check();
  await expect(page.getByRole("spinbutton", { name: "Cells per region" })).toHaveAttribute("aria-valuenow", "3");
  await expect(page.getByText("8 cells cannot be split evenly into regions of 3.")).toBeVisible();
  await page.getByRole("button", { name: "Increase cells per region" }).click();

  await page.getByLabel("Puzzle title").fill("Four by two");
  await expect(page.getByLabel("Puzzle title")).toHaveValue("Four by two");

  await chooseTool(page, "Yellow clue");
  await cell(page, "D1").click();
  await expectCell(page, "D1", "yellow clue");
  await chooseTool(page, "Blue clue");
  await cell(page, "A1").click();
  await expectCell(page, "A1", "blue clue");
  await setSideClue(page, "A1", "A2", "border");

  // Undo steps back through the side clue and the color clue; redo replays them.
  await page.getByRole("button", { name: "Undo: Fix side A1–A2 border" }).click();
  await expectSide(page, "A1", "A2", "no clue");
  await cell(page, "A1").focus();
  await expect(cell(page, "A1")).toBeFocused();
  await page.keyboard.press("Control+z");
  await expectCell(page, "A1", "no clue");
  await page.keyboard.press("Control+Shift+z");
  await expectCell(page, "A1", "blue clue");
  await page.getByRole("button", { name: /^Redo: Fix side A1–A2 border/ }).click();
  await expectSide(page, "A1", "A2", "fixed border");

  await analyze(page, "unique");
  await page.getByRole("button", { name: "Decrease columns" }).click();
  await page.getByRole("button", { name: "Resize and remove" }).click();
  await expect(analysisStatus(page)).toContainText("The puzzle changed");
  await expect(cell(page, "D1")).toHaveCount(0);
});

test("the keyboard alone can navigate and edit cells and sides", async ({ page }) => {
  await page.getByRole("button", { name: "Blank board" }).click();
  await cell(page, "A1").focus();
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, "B1")).toBeFocused();
  await page.keyboard.press("b");
  await expectCell(page, "B1", "blue clue");
  await page.keyboard.press("y");
  await expectCell(page, "B1", "yellow clue");
  await page.keyboard.press("Delete");
  await expectCell(page, "B1", "no clue");

  // Tool shortcuts and Space apply the selected tool.
  await page.keyboard.press("2");
  await expect(page.getByRole("radio", { name: "Yellow clue" })).toBeChecked();
  await page.keyboard.press("Space");
  await expectCell(page, "B1", "yellow clue");

  // Shift+Arrow selects a side; B fixes a border, O fixes it open, Enter cycles.
  await page.keyboard.press("Shift+ArrowDown");
  await expect(side(page, "B1", "B2")).toBeFocused();
  await expect(page.getByTestId("focus-ring")).toBeVisible();
  await page.keyboard.press("b");
  await expectSide(page, "B1", "B2", "fixed border");
  await page.keyboard.press("o");
  await expectSide(page, "B1", "B2", "fixed open");
  await page.keyboard.press("Enter");
  await expectSide(page, "B1", "B2", "no clue");
  await page.keyboard.press("ArrowRight");
  await expect(side(page, "C1", "C2")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(cell(page, "C2")).toBeFocused();

  // X cuts out a cell; holes stay reachable in design so they can be restored.
  await page.keyboard.press("x");
  await expectCell(page, "C2", "cut out");
  await page.keyboard.press("ArrowLeft");
  await expect(cell(page, "B2")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, "C2")).toBeFocused();
  await page.keyboard.press("Control+z");
  await expectCell(page, "C2", "no clue");

  // The board is one tab stop: Tab leaves it rather than walking every cell.
  await page.keyboard.press("Tab");
  await expect(board(page).locator(":focus")).toHaveCount(0);
});

test("the last cell cannot be cut out", async ({ page }) => {
  await page.getByRole("button", { name: "Decrease columns" }).click();
  await page.getByRole("button", { name: "Decrease columns" }).click();
  await page.getByRole("button", { name: "Decrease rows" }).click();
  await page.getByRole("button", { name: "Resize and remove" }).click();
  await expect(board(page)).toHaveAccessibleName(/1 column by 1 row$/);
  await chooseTool(page, "Cut / restore");
  await cell(page, "A1").click();
  await expectCell(page, "A1", "blue clue");
  await expect(page.getByTestId("announcer")).toHaveText(/last cell cannot be cut/);
});
