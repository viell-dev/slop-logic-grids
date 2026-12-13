import { expect, test } from "@playwright/test";
import { board, cell, openApp, openPuzzleData, setMode, side } from "./helpers";

// B2 is both a fixed background cell and the anchor for a two-digit area.
// The sides above it and to its right can still be edited.
test.beforeEach(async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, {
    version: 5,
    title: "Two marks in B2",
    width: 4,
    height: 4,
    answerMode: "both",
    holes: [],
    colors: [[5, "yellow"]],
    edges: [],
    relations: [],
    areas: [[5, 16]],
    rules: {
      alternate: false,
      regionSize: null,
      regionShape: null,
      runs: { ink: "blue", rows: [null, [], null, null], columns: [null, null, null, null] },
    },
  });
});

test("tapping the top of a number edits it and leaves the nearby border alone", async ({ page, hasTouch }) => {
  await setMode(page, "Design");
  await page.locator("label.tool", { hasText: "Area size" }).click();
  const number = board(page).getByTestId("area-tag").locator("rect");
  await number.scrollIntoViewIfNeeded();
  const box = await number.boundingBox();
  if (!box) throw new Error("Missing area number");
  // The side's generous hit area would otherwise extend into the top of the number.
  const x = box.x + box.width * 0.48;
  const y = box.y + box.height * 0.08;
  if (hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page.getByTestId("area-input")).toHaveValue("16");
  await page.keyboard.press("Escape");
  const above = side(page, "B1", "B2");
  await expect(above).not.toHaveAccessibleName(/border/);
  await above.click();
  await expect(above).toHaveAccessibleName(/border/);
});

test("an out-of-range entry cannot silently save its first two digits", async ({ page }) => {
  await setMode(page, "Design");
  await cell(page, "B2").press("a");
  const input = page.getByTestId("area-input");
  await input.fill("120");
  await input.press("Enter");
  await expect(page.getByTestId("area-editor")).toBeVisible();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await page.keyboard.press("Escape");
  await expect(board(page).getByTestId("area-tag")).toHaveText("16");
});

test("the background cross leaves the number readable", async ({ page }) => {
  const gap = await board(page).evaluate((grid) => {
    const number = grid.querySelector(".board__area-tag")!.getBoundingClientRect();
    const cross = grid.querySelector(".board__run-cross")!.getBoundingClientRect();
    return cross.top - number.bottom;
  });
  expect(gap).toBeGreaterThan(0);
});
