import { expect, test, type Locator } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { board, cell, exportPuzzle, openApp, openPuzzleData, setMode, side } from "./helpers";

const example = fileURLToPath(new URL("../examples/a-stitch-apart.logic-grid.json", import.meta.url));
const ring = JSON.parse(readFileSync(example, "utf8"));

test("a run crosses a required border and only explicit marks survive reload", async ({ page, hasTouch }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, ring);
  const select = (locator: Locator) => hasTouch ? locator.tap() : locator.click();
  const pick = (id: string) => select(page.getByTestId(`tile-tool-${id}`).locator(".."));
  const verdict = page.getByTestId("check-status");
  await select(board(page).getByRole("button", { name: /^Row 2 run 1 of 2/ }));
  await expect(page.getByTestId("tile-tool-W")).toBeChecked();
  await select(cell(page, "A2"));
  await pick("B");
  await select(cell(page, "A3"));
  await pick("A");
  await select(cell(page, "B3"));
  await select(cell(page, "C2"));
  await select(side(page, "A1", "B1"));
  await select(side(page, "A3", "B3"));

  // Every run fits, but B1 still shares a region with more than two cells.
  await select(page.getByTestId("check"));
  await expect(verdict).toContainText("Not a solution");
  await select(side(page, "C1", "C2"));
  await expect(verdict).toContainText("Solved!");
  await select(page.getByTestId("tile-undo"));
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);
  await select(page.getByTestId("tile-redo"));
  await expect(verdict).toContainText("Solved!");

  await page.reload();
  await expect(side(page, "C1", "C2")).toHaveAccessibleName(/border/);
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);
  await expect(cell(page, "A1")).toHaveAccessibleName(/undecided/);
  await expect(page.getByTestId("play-progress")).toContainText("5 of 8 cells marked");
  await select(page.getByTestId("check"));
  await expect(verdict).toContainText("Solved!");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(ring);
});

test("clue examples fit the author's palette and flow with the instructions", async ({ page, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 360 : 1280, height: 820 });
  await openApp(page);
  // A file can use any single letter. Neither A nor W is guaranteed to be available.
  const tileRuns = {
    ...ring.tileRuns,
    tiles: [{ id: "Z", kind: "solid", ink: 1 }],
    fixed: [],
    rows: [null, [], [[1, "Z"]]],
    columns: [null, null, null],
  };
  await openPuzzleData(page, { ...ring, tileRuns });
  await setMode(page, "Design");
  await page.getByTestId("edit-tile-clues").click();
  const help = page.getByTestId("tile-clue-editor").locator(".run-editor__help");
  await expect(help.locator("kbd").first()).toHaveText("1Z");
  // A flex row puts each stretch of prose in its own column and stretches the keys to full height.
  const heights = await help.locator("kbd").evaluateAll((keys) =>
    keys.map((key) => key.getBoundingClientRect().height / parseFloat(getComputedStyle(key).fontSize)),
  );
  expect(heights.length).toBeGreaterThan(0);
  expect(Math.max(...heights)).toBeLessThan(2.5);
});
