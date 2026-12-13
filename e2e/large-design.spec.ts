import { expect, test, type Page } from "@playwright/test";
import {
  analyze,
  board,
  cell,
  checkStatus,
  chooseTool,
  dragThrough,
  expectCell,
  expectSide,
  exportPuzzle,
  openApp,
  openPuzzleData,
  playInFreshBrowser,
  readFixture,
  setMode,
  setSideClue,
} from "./helpers";

async function resize(page: Page, width: number, height: number): Promise<void> {
  await page.getByTestId("resize-board").click();
  await page.getByTestId("size-width").fill(String(width));
  await page.getByTestId("size-height").fill(String(height));
  await page.getByRole("button", { name: "Apply size" }).click();
}

test.beforeEach(async ({ page }) => openApp(page));

test("size is chosen once, survives changing starters, and a nine by nine picture can include digits", async ({ page }) => {
  await page.getByTestId("new-puzzle").click();
  const start = page.getByTestId("start-puzzle");
  const width = page.getByTestId("size-width");
  const height = page.getByTestId("size-height");
  for (const invalid of ["26", "", "-1", "3.5", "0"]) {
    await width.fill(invalid);
    await expect(start).toBeDisabled();
  }
  await width.fill("13");
  await height.fill("21");
  await page.getByRole("button", { name: "Swap columns and rows" }).click();
  await page.getByTestId("starter-regions").check();
  await page.getByTestId("starter-picture").check();
  await expect(width).toHaveValue("21");
  await expect(height).toHaveValue("13");
  await expect(page.getByTestId("starter-add-digits")).toHaveCount(0);
  await page.getByRole("button", { name: "9 × 9", exact: true }).click();
  await page.getByTestId("starter-add-digits").check();
  await start.click();
  await expect(page.getByTestId("active-rules")).toContainText("3 × 3 boxes");
  await expect(page.getByTestId("active-rules")).toContainText("independent runs");
});

test("cropping the last row lists the losses and undo restores cells, a side and play marks", async ({ page }, info) => {
  await page.getByTestId("new-puzzle").click();
  await page.getByRole("button", { name: "25 × 25", exact: true }).click();
  await page.getByTestId("start-puzzle").click();
  await chooseTool(page, "Cut / restore");
  await cell(page, "B12").click();
  await chooseTool(page, "Yellow clue");
  await cell(page, "Y25").click();
  await setSideClue(page, "X25", "Y25", "border");
  await setMode(page, "Play");
  await cell(page, "C17").click();
  await cell(page, "W25").click();
  await setMode(page, "Design");
  await resize(page, 24, 24);
  const warning = page.getByTestId("confirm-dialog");
  await expect(warning).toContainText("1 fixed color clue");
  await expect(warning).toContainText("1 fixed side clue");
  await expect(warning).toContainText("1 cell color marked in Play");
  await page.keyboard.press("Escape");
  await expectCell(page, "Y25", "yellow clue");
  await resize(page, 24, 24);
  await warning.getByRole("button", { name: "Resize and remove" }).click();
  await expect(board(page)).toHaveAccessibleName(/24 columns by 24 rows/);
  await setMode(page, "Play");
  await expectCell(page, "C17", "blue");
  await setMode(page, "Design");
  await page.getByRole("button", { name: /^Undo: Resize board/ }).click();
  await expectCell(page, "Y25", "yellow clue");
  await expectSide(page, "X25", "Y25", "fixed border");
  await setMode(page, "Play");
  await expectCell(page, "W25", "blue");
  await setMode(page, "Design");
  await page.getByRole("button", { name: /^Redo: Resize board/ }).click();
  expect((await exportPuzzle(page, info)).json).toMatchObject({
    version: 14, width: 24, height: 24, holes: [265], colors: [], edges: [],
  });
});

test("the overview goes to the last cell without marking it and keeps clues for the entire line", async ({ page, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 360 : 1280, height: 820 });
  const [frame] = readFixture<{ puzzle: unknown }[]>("large-grids.json");
  await openPuzzleData(page, frame!.puzzle);
  const overview = page.getByTestId("zoom-overview");
  await overview.click();
  const corner = page.getByRole("button", { name: "Go to bottom right" });
  if (isMobile) {
    const box = (await corner.boundingBox())!;
    await corner.tap({ position: { x: box.width - 3, y: box.height - 3 } });
  }
  else await corner.press("Enter");
  await expect(page.getByTestId("zoom-fit")).toHaveAttribute("aria-pressed", "false");
  const last = cell(page, "T15");
  await expect(last).toBeInViewport();
  await expectCell(page, "T15", "blank");
  await expect(last).toBeFocused();
  const lines = page.getByTestId("zoom-clues");
  await expect(lines).toContainText("Row 15 clue 20");
  await expect(lines).toContainText("Column T clue 15");
  await last.press("ArrowLeft");
  await expect(lines).toContainText("Column S clue 1 1");
  await expect(page.getByTestId("play-progress")).toContainText("0 of 300 cells marked");
  await overview.click();
  await page.getByRole("button", { name: "Go to top left" }).press("Enter");
  await expect(cell(page, "A1")).toBeInViewport();
  await page.getByTestId("zoom-fit").click();
  await expect(page.getByTestId("zoom-level")).toHaveText("100%");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("jump between sections of a drawing and apply the full lines in one edit", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await page.getByTestId("new-puzzle").click();
  await page.getByRole("button", { name: "20 × 15", exact: true }).click();
  await page.getByTestId("starter-picture").check();
  await page.getByTestId("start-puzzle").click();
  await page.getByTestId("draw-picture").click();
  const first = page.getByTestId("picture-cell-0");
  const last = page.getByTestId("picture-cell-299");
  await first.click();
  await page.getByTestId("picture-overview").click();
  await page.getByRole("button", { name: "Go to bottom right" }).press("Enter");
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await expect(last).toHaveAttribute("aria-pressed", "false");
  await last.press("Space");
  await page.getByTestId("picture-overview").click();
  await page.getByRole("button", { name: "Go to top left" }).press("Enter");
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("picture-readout")).toContainText("2 of 300 cells inked");
  await page.getByTestId("save-picture").click();
  await expect(page.getByTestId("run-row-14")).toHaveAccessibleName(/Row 15 clue 1/);
  await page.getByRole("button", { name: "Undo: Generate clues from picture" }).click();
  await expect(page.getByTestId("run-row-14")).toHaveAccessibleName(/Row 15 has no clue/);
  await page.getByRole("button", { name: "Redo: Generate clues from picture" }).click();
  await page.getByTestId("draw-picture").click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(last).toHaveAttribute("aria-pressed", "true");
});

test("a frame's complete clues lead to the same picture in a fresh player", async ({ browser, page }, info) => {
  const [frame] = readFixture<{ puzzle: unknown }[]>("large-grids.json");
  await openPuzzleData(page, frame!.puzzle);
  await setMode(page, "Design");
  await analyze(page, "unique");
  const { file } = await exportPuzzle(page, info);
  await playInFreshBrowser(browser, file, async (player) => {
    // Load the engine worker with a check of the empty board before disconnecting.
    await player.getByTestId("check").click();
    await expect(checkStatus(player).locator("[data-verdict]")).toHaveAttribute("data-verdict", "bad");
    await player.context().setOffline(true);
    await board(player).scrollIntoViewIfNeeded();
    const corners = ["A1", "T1", "T15", "A15", "A1"];
    await dragThrough(player, corners.map((name) => cell(player, name)), false);
    await expect(player.getByTestId("play-progress")).toContainText("66 ink");
    await expect(player.getByTestId("solved-badge")).toBeVisible();
  });
});
