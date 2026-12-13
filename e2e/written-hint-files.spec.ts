import { expect, test, type Page } from "@playwright/test";
import {
  analyze, checkStatus, exportPuzzle, openApp, openPuzzleData, playInFreshBrowser, playUniqueAnswer,
  readFixture, setMode,
} from "./helpers";

const reveal = (page: Page) => page.getByTestId("reveal-author-hint");
const text = (page: Page) => page.getByTestId("author-hint-text");

test("advice on a legacy grid travels with the file, with no reveal progress or effect on checking", async ({ page, browser }, info) => {
  const original = readFixture<object>("unique.json");
  const advice = "Look at the open sides.\nThen compare the colors.";
  await openApp(page);
  await openPuzzleData(page, original);
  await setMode(page, "Design");
  await page.getByTestId("edit-author-hints").click();
  await page.getByTestId("add-author-hint").click();
  await page.getByTestId("author-hint-input").fill(advice);
  await page.getByTestId("save-author-hints").click();
  await page.getByRole("button", { name: "Undo: Edit author hints" }).click();
  await expect(page.getByTestId("edit-author-hints")).toHaveText("Write author hints");
  await page.getByRole("button", { name: "Redo: Edit author hints" }).click();
  await analyze(page, "unique");
  await setMode(page, "Play");
  await reveal(page).click();
  await expect(text(page)).toHaveText(advice);
  const { file, json } = await exportPuzzle(page, info);
  expect(json).toEqual({ ...original, authorHints: [advice] });
  await playInFreshBrowser(browser, file, async (player) => {
    await expect(reveal(player)).toBeVisible();
    await expect(text(player)).toHaveCount(0);
    await playUniqueAnswer(player);
    await player.getByTestId("check").click();
    await expect(checkStatus(player)).toContainText("Solved!");
    await reveal(player).click();
    await expect(text(player)).toHaveText(advice);
    await expect(checkStatus(player)).toContainText("Solved!");
  });
});

test("the player can read advice alongside an explained move and undo just that move", async ({ page }) => {
  const grid = readFixture<object>("../examples/morning-squares.logic-grid.json");
  const advice = "Scan each box for missing digits.";
  await openApp(page);
  await openPuzzleData(page, { ...grid, authorHints: [advice] });
  await page.getByTestId("digit-hint").click();
  const status = page.getByTestId("digit-hint-status");
  await expect(status.locator("[data-hint]")).toHaveAttribute("data-hint", "placed");
  const explanation = await status.innerText();
  await reveal(page).click();
  await expect(text(page)).toHaveText(advice);
  expect(await status.innerText()).toBe(explanation);
  await page.getByTestId("digit-undo").click();
  await expect(page.getByTestId("digit-progress")).toHaveText("40 of 81 cells filled");
  await expect(text(page)).toHaveText(advice);
  await page.reload();
  await expect(reveal(page)).toBeVisible();
  await expect(text(page)).toHaveCount(0);
});

test("a hybrid can offer written hints even without an automatic move", async ({ page }) => {
  const grid = readFixture<{ authorHints: string[] }>("../examples/even-picture.logic-grid.json");
  await openApp(page);
  await openPuzzleData(page, grid);
  await expect(page.getByTestId("digit-hint-unavailable")).toContainText("Automatic hints");
  await reveal(page).click();
  await expect(text(page)).toHaveText(grid.authorHints[0]!);
  await expect(page.getByText(grid.authorHints[1]!, { exact: true })).toHaveCount(0);
  await page.getByTestId("digit-cell-1").click();
  await page.keyboard.press("2");
  await expect(text(page)).toHaveText(grid.authorHints[0]!);
  await page.getByTestId("switch-to-grid").click();
  await page.getByTestId("switch-to-digits").click();
  await expect(reveal(page)).toHaveText("Reveal hint 1 of 3");
  await expect(text(page)).toHaveCount(0);
  await expect(page.getByTestId("digit-cell-1")).toHaveText("2");
  await reveal(page).click();
  await openPuzzleData(page, grid);
  await expect(reveal(page)).toHaveText("Reveal hint 1 of 3");
  await expect(text(page)).toHaveCount(0);
});
