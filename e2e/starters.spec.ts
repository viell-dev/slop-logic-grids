import { expect, test, type Page } from "@playwright/test";
import { analysisStatus, analyze, exportPuzzle, openApp, readFixture, setMode } from "./helpers";

async function start(page: Page, name: string): Promise<void> {
  await page.getByTestId("new-puzzle").click();
  await page.getByTestId(`starter-${name}`).check();
  await page.getByTestId("start-puzzle").click();
  await expect(page.getByTestId("starter-dialog")).toHaveCount(0);
}

async function prioritize(page: Page, name: string): Promise<void> {
  const button = page.getByTestId(`layout-${name}`);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-tools]").first()).toHaveAttribute("data-tools", name);
}

test("a layout moves tools without editing a design or restarting analysis", async ({ page }, info) => {
  await openApp(page);
  await start(page, "even");
  await expect(page.getByTestId("layout-runs")).toHaveAttribute("aria-pressed", "true");
  const current = page.locator("#digit-board-frame").getByTestId("digit-cell-1");
  await setMode(page, "Play");
  await current.click();
  await page.keyboard.press("2");
  await setMode(page, "Design");
  await analyze(page, "unique");
  const undo = page.getByTestId("digit-undo");
  const prior = await undo.getAttribute("aria-label");
  await page.getByTestId("digit-paste").fill("unfinished");
  for (const name of ["digits", "board", "runs"]) {
    await prioritize(page, name);
    await expect(current).toHaveAttribute("aria-selected", "true");
    await expect(analysisStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "unique");
    await expect(undo).toHaveAttribute("aria-label", prior!);
    await expect(page.getByTestId("digit-paste")).toHaveValue("unfinished");
    await expect(page.getByTestId("active-rules")).toContainText("runs on 2, 4");
  }
  expect((await exportPuzzle(page, info)).json).toEqual(readFixture("../examples/even-picture.logic-grid.json"));
  await setMode(page, "Play");
  await expect(current).toHaveText("2");
  await page.reload();
  await expect(current).toHaveText("2");
  await setMode(page, "Design");
  await expect(page.getByTestId("layout-runs")).toHaveAttribute("aria-pressed", "true");
});

test("the 9 × 9 example links prime digits to run clues and reopens for play", async ({ page }, info) => {
  await openApp(page);
  await start(page, "prime");
  await expect(page.getByTestId("active-rules")).toContainText("runs on 2, 3, 5, 7");
  await analyze(page, "unique");
  const { file, json } = await exportPuzzle(page, info);
  expect(json).toEqual(readFixture("../examples/prime-time.logic-grid.json"));
  await page.getByTestId("file-input").setInputFiles(file);
  await expect(page.getByTestId("digit-hint-unavailable")).toBeVisible();
  await expect(page.getByRole("grid")).toHaveAccessibleName(/run clues linked to digits/);
  await expect(page.getByRole("gridcell")).toHaveCount(81);
});

test("start from runs, add digits, link the layers and go back to the original draft", async ({ page }) => {
  await openApp(page);
  await start(page, "picture");
  await page.getByLabel("Puzzle title").fill("My picture");
  await page.getByTestId("edit-runs").click();
  await page.getByTestId("run-input-row-2").fill("1 1");
  await page.getByTestId("run-input-row-3").fill("2");
  await page.getByTestId("run-input-column-3").fill("2");
  await page.getByTestId("save-runs").click();
  await prioritize(page, "digits");
  await page.getByTestId("add-digits").click();
  await expect(page.getByTestId("starter-dialog")).toContainText("Morning squares");
  await page.getByTestId("start-puzzle").click();
  await expect(page.getByTestId("digit-title")).toHaveValue("My picture");
  await expect(page.getByTestId("active-rules")).toContainText("independent runs");
  await page.getByTestId("digit-paste").fill("1.4...1.........");
  await page.getByTestId("digit-paste-apply").click();
  await page.getByTestId("edit-digit-runs").click();
  await expect(page.getByTestId("digit-run-input-row-2")).toHaveValue("1 1");
  await page.getByTestId("shade-preset-even").click();
  await page.getByTestId("save-digit-runs").click();
  await analyze(page, "unique");
  await prioritize(page, "board");
  await page.getByTestId("digit-undo").click();
  await expect(page.getByTestId("active-rules")).toContainText("independent runs");
  await analyze(page, "multiple");
  await page.getByTestId("switch-to-grid").click();
  await expect(page.getByLabel("Puzzle title")).toHaveValue("My picture");
  await page.getByTestId("edit-runs").click();
  await expect(page.getByTestId("run-input-column-3")).toHaveValue("2");
});

test("a template is an explicit, undoable replacement and cancel leaves the draft alone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await openApp(page);
  await page.getByLabel("Puzzle title").fill("First work");
  await prioritize(page, "digits");
  await expect(page.getByTestId("digit-requirements")).toContainText("4 × 4");
  await page.getByTestId("new-puzzle").click();
  await page.getByTestId("starter-picture").check();
  await expect(page.getByTestId("starter-dialog")).toContainText("First work");
  await expect(page.getByTestId("start-puzzle")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Puzzle title")).toHaveValue("First work");
  await expect(page.getByTestId("new-puzzle")).toBeFocused();
  await start(page, "picture");
  await expect(page.getByTestId("edit-runs")).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(page.getByLabel("Puzzle title")).toHaveValue("First work");
  await start(page, "mini");
  await expect(page.getByRole("gridcell")).toHaveCount(16);
  await expect(page.getByTestId("layout-digits")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("edit-digit-runs")).toBeVisible();
  await page.getByTestId("edit-digit-runs").click();
  await expect(page.getByTestId("save-digit-runs")).toBeInViewport({ ratio: 1 });
  await page.getByTestId("cancel-digit-runs").click();
  await page.getByTestId("digit-undo").click();
  await expect(page.getByTestId("digit-title")).toHaveValue("Morning squares");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
