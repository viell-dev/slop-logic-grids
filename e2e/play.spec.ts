import { expect, test } from "@playwright/test";
import {
  analyze,
  answerModeButton,
  board,
  cell,
  checkStatus,
  expectCell,
  expectSide,
  makeUniqueFromExample,
  openApp,
  playUniqueAnswer,
  setMode,
  side,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await makeUniqueFromExample(page);
  await analyze(page, "unique");
});

test("undoing the final border clears automatic success before a manual check", async ({ page }) => {
  await answerModeButton(page, "Borders").click();
  await page.getByRole("button", { name: "Switch and remove" }).click();
  await setMode(page, "Play");
  await side(page, "B1", "C1").click();
  await side(page, "B1", "B2").click();
  await side(page, "A2", "B2").click();
  const badge = page.getByTestId("solved-badge");
  await expect(badge).toBeVisible();
  await expect(checkStatus(page)).toContainText("Solved!");

  await page.getByTestId("region-undo").click();
  await expect(badge).toBeHidden();
  await expect(checkStatus(page)).not.toContainText("Solved!");
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Not a solution yet");
  await expect(badge).toBeHidden();

  await page.getByTestId("region-redo").click();
  await expect(badge).toBeVisible();
  await expect(checkStatus(page)).toContainText("Solved!");
});

test("resizing keeps marks by coordinate, replacing clears them and undo restores them", async ({ page }) => {
  await setMode(page, "Play");
  await cell(page, "B2").click();
  await side(page, "B1", "C1").click();
  for (const name of ["Increase columns", "Blank board", "Worked example"]) {
    await setMode(page, "Design");
    await page.getByRole("button", { name }).click();
    await setMode(page, "Play");
    const resizing = name === "Increase columns";
    await expectCell(page, "B2", resizing ? "blue" : "uncolored");
    await expectCell(page, "A2", "uncolored");
    await expectSide(page, "B1", "C1", resizing ? "border" : "open");
    await setMode(page, "Design");
    await page.getByRole("button", { name: /^Undo:/ }).click();
    await setMode(page, "Play");
    await expectCell(page, "B2", "blue");
    await expectSide(page, "B1", "C1", "border");
  }
});

test("a player solves the unique puzzle without seeing the answer first", async ({ page }) => {
  await setMode(page, "Play");

  // Nothing about the answer is visible on entry: no analysis, unmarked cells, locked givens.
  await expect(page.getByTestId("analysis-status")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Groups of three" })).toBeVisible();
  await expectCell(page, "A1", "blue, fixed");
  for (const name of ["B1", "C1", "A2", "B2", "C2"]) await expectCell(page, name, "uncolored");
  await expectSide(page, "A1", "B1", "open, fixed");
  await expectSide(page, "B1", "C1", "open");
  await expect(page.getByTestId("play-progress")).toContainText("1 of 6 cells colored");

  // Givens cannot be changed.
  await cell(page, "A1").click();
  await side(page, "A1", "A2").click();
  await expectCell(page, "A1", "blue, fixed");
  await expectSide(page, "A1", "A2", "open, fixed");

  // An incomplete answer is reported without running the engine.
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Still blank: B1, C1, A2, B2, C2");

  // Colors alone leave one region of six cells, which breaks the size rule.
  for (const [name, count] of [["B1", 2], ["C1", 1], ["A2", 2], ["B2", 1], ["C2", 2]] as const) {
    for (let index = 0; index < count; index += 1) await cell(page, name).click();
  }
  await expectCell(page, "B1", "yellow");
  await expectCell(page, "C1", "blue");
  await page.getByTestId("check").click();
  await expect(checkStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "bad");

  // Any change to the marks makes the verdict stale.
  await side(page, "B1", "C1").click();
  await expect(checkStatus(page)).toContainText("Marks changed");
  await side(page, "B1", "B2").click();
  await side(page, "A2", "B2").click();
  await page.getByTestId("check").click();
  await expect(checkStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "good");
  await expect(checkStatus(page)).toContainText("Solved!");

  // Reset clears the marks and can be taken back.
  await page.getByRole("button", { name: "Reset" }).click();
  await expectCell(page, "B1", "uncolored");
  await expectSide(page, "B1", "C1", "open");
  await page.getByRole("button", { name: "Bring them back" }).click();
  await expectCell(page, "B1", "yellow");
  await expectSide(page, "B1", "C1", "border");

  // Returning to design keeps the original clues and the author's analysis.
  await setMode(page, "Design");
  await expectCell(page, "A1", "blue clue");
  await expectCell(page, "B1", "no clue");
  await expectSide(page, "A1", "B1", "fixed open");
  await expectSide(page, "B1", "C1", "no clue");
  await expect(page.locator("[data-verdict='unique']")).toBeVisible();
});

test("a player can solve with the keyboard", async ({ page }) => {
  await setMode(page, "Play");
  await cell(page, "A1").focus();
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, "B1")).toBeFocused();
  await page.keyboard.press("y");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("b");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("y");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Space");
  await expectCell(page, "B2", "blue");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await expectCell(page, "A2", "yellow");

  // From A2, select its right side and draw a border; then move along to the other two.
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("b");
  await expectSide(page, "A2", "B2", "border");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Enter");
  await expectSide(page, "B1", "B2", "border");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Space");
  await expectSide(page, "B1", "C1", "border");

  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Solved!");

  // Delete clears a mark again.
  await cell(page, "C2").focus();
  await page.keyboard.press("Delete");
  await expectCell(page, "C2", "uncolored");
  await expect(board(page)).toBeVisible();
});

test("the play board reflows on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await setMode(page, "Play");
  await playUniqueAnswer(page);
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Solved!");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
