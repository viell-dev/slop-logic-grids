import { expect, test, type Page } from "@playwright/test";
import { engineLog, holdEngine, settledLog, watchEngine } from "./engine-log";
import { fixturePath, openApp, setMode } from "./helpers";

const hint = (page: Page) => page.getByTestId("digit-hint");
const progress = (page: Page) => page.getByTestId("digit-progress");
const a1 = (page: Page) => page.getByTestId("digit-cell-0");

// Hold the request at the worker boundary. Each test releases every request, including ones whose
// workers were terminated. A superseded request should have been dropped before it could reply.
async function startHint(page: Page): Promise<void> {
  await holdEngine(page, true);
  await hint(page).click();
  await expect.poll(async () => (await engineLog(page)).filter((e) => e.op === "hint" && e.state === "pending")).toHaveLength(1);
}

async function expectDropped(page: Page): Promise<void> {
  await holdEngine(page, false);
  const last = (await settledLog(page)).filter((entry) => entry.op === "hint").at(-1);
  expect(last).toMatchObject({ state: "dropped", status: null });
}

test.beforeEach(async ({ page }) => {
  await watchEngine(page);
  await openApp(page);
  await page.getByTestId("switch-to-digits").click();
  await expect(progress(page)).toHaveText("40 of 81 cells filled");
});

test("pressing Hint again while it is working asks for just one step", async ({ page }) => {
  await startHint(page);
  // A second activation must be harmless even when focus is still on the same button.
  await hint(page).evaluate((button: HTMLButtonElement) => button.click());
  await holdEngine(page, false);
  await expect(progress(page)).toHaveText("41 of 81 cells filled");
  const hints = (await settledLog(page)).filter((entry) => entry.op === "hint");
  expect(hints).toHaveLength(1);
  expect(hints[0]).toMatchObject({ state: "replied", status: "hint" });
  await page.getByTestId("digit-undo").click();
  await expect(progress(page)).toHaveText("40 of 81 cells filled");
  await expect(page.getByTestId("digit-undo")).toBeDisabled();
});

test("an entry or a pencil mark supersedes a hint, and a fresh hint still works", async ({ page }) => {
  await startHint(page);
  await a1(page).click();
  await page.keyboard.press("3");
  await expectDropped(page);
  await expect(progress(page)).toHaveText("41 of 81 cells filled");
  await expect(a1(page)).toHaveAccessibleName(/Cell A1: 3/);

  await page.getByTestId("digit-undo").click();
  await startHint(page);
  await a1(page).click();
  await page.keyboard.press("n");
  await page.keyboard.press("1");
  await expectDropped(page);
  await expect(a1(page)).toHaveAccessibleName(/notes 1/);
  await expect(progress(page)).toHaveText("40 of 81 cells filled");

  await hint(page).click();
  await expect(progress(page)).toHaveText("41 of 81 cells filled");
  await page.getByTestId("digit-undo").click();
  await expect(a1(page)).toHaveAccessibleName(/notes 1/);
});

test("a hint requested before reset, undo or redo cannot add a history step", async ({ page }) => {
  await a1(page).click();
  await page.keyboard.press("3");
  for (const action of ["reset", "undo", "redo"]) {
    await startHint(page);
    await page.getByTestId(`digit-${action}`).click();
    await expectDropped(page);
    await expect(progress(page)).toHaveText(`${action === "undo" ? 41 : 40} of 81 cells filled`);
  }
  await page.getByTestId("digit-undo").click();
  await expect(a1(page)).toHaveAccessibleName(/Cell A1: 3/);
});

test("switching modes, leaving Sudoku or importing a puzzle drops a pending hint", async ({ page }) => {
  await startHint(page);
  await setMode(page, "Design");
  await expectDropped(page);
  await setMode(page, "Play");
  await expect(page.getByTestId("digit-undo")).toBeDisabled();

  await startHint(page);
  await page.getByTestId("switch-to-grid").click();
  await expectDropped(page);
  await page.getByTestId("switch-to-digits").click();
  await expect(progress(page)).toHaveText("40 of 81 cells filled");

  await startHint(page);
  await page.getByTestId("file-input").setInputFiles(fixturePath("../examples/four-corners.logic-grid.json"));
  await expect(progress(page)).toHaveText("6 of 16 cells filled");
  await expectDropped(page);
  await expect(page.getByTestId("digit-undo")).toBeDisabled();
  await hint(page).click();
  await expect(progress(page)).toHaveText("7 of 16 cells filled");
});
