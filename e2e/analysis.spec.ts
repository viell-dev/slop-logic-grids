import { expect, test, type Page, type Route } from "@playwright/test";
import {
  analysisStatus,
  analyze,
  cell,
  checkStatus,
  makeUniqueFromExample,
  openApp,
  openPuzzleData,
  playUniqueAnswer,
  readFixture,
  setMode,
} from "./helpers";

/**
 * Holds every WebAssembly download until released, so a search is reliably still in flight while
 * the test moves focus, edits the puzzle or cancels. The engine fetches its module on the first
 * analysis or answer check.
 */
async function gateEngine(page: Page): Promise<{ release: () => void; requested: Promise<void> }> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markRequested!: () => void;
  const requested = new Promise<void>((resolve) => {
    markRequested = resolve;
  });
  await page.route("**/*.wasm", async (route: Route) => {
    markRequested();
    await released;
    await route.continue();
  });
  return { release, requested };
}

test("the engine loads from the static build under a URL subpath without other origins", async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? "").origin;
  const basePath = new URL(baseURL ?? "").pathname;
  const foreign: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["blob:", "data:"].includes(url.protocol) && url.origin !== origin) foreign.push(request.url());
  });
  const wasm = page.waitForResponse((response) => response.url().endsWith(".wasm"));
  await openApp(page);
  await analyze(page, "multiple");
  const response = await wasm;
  expect(response.status()).toBe(200);
  expect(new URL(response.url()).pathname.startsWith(basePath)).toBe(true);
  expect(response.headers()["content-type"]).toContain("application/wasm");
  expect(foreign).toEqual([]);
});

test("an edit during analysis discards the late result", async ({ page }) => {
  const gate = await gateEngine(page);
  await openApp(page);

  await page.getByTestId("analyze").click();
  await gate.requested;
  await expect(analysisStatus(page)).toContainText("Searching for answers");

  // The example has two answers; the edit makes it unique while the first search is held.
  await makeUniqueFromExample(page);
  await expect(analysisStatus(page)).toContainText("The puzzle changed");
  gate.release();

  // Give a stale reply every chance to arrive; it must never replace the outdated notice.
  await page.waitForTimeout(1_500);
  await expect(analysisStatus(page)).toContainText("The puzzle changed");
  await expect(page.locator("[data-verdict='multiple']")).toHaveCount(0);
  await expect(page.getByTestId("differences")).toHaveCount(0);

  await analyze(page, "unique");
});

test("editing tile clues during analysis discards the original solution", async ({ page }) => {
  const cases = readFixture<{ name: string; puzzle: unknown }[]>("tiles.json");
  const original = cases.find((entry) => entry.name === "Three by two");
  if (!original) throw new Error("Missing three by two tile fixture");
  const gate = await gateEngine(page);
  await openApp(page);
  await openPuzzleData(page, original.puzzle);
  await setMode(page, "Design");
  try {
    await page.getByTestId("analyze").click();
    await gate.requested;
    await expect(analysisStatus(page)).toContainText("Searching for answers");
    // Both corner cells need white, so a background-only first row rules out the original answer.
    await page.getByTestId("edit-tile-clues").click();
    await page.getByTestId("tile-input-row-0").fill("0");
    await page.getByTestId("save-tile-clues").click();
    await expect(analysisStatus(page)).toContainText("The puzzle changed");
  } finally {
    gate.release();
  }
  await analyze(page, "none");
  await expect(analysisStatus(page).locator("[data-verdict='unique']")).toHaveCount(0);
  await page.getByRole("button", { name: /^Undo:/ }).click();
  await analyze(page, "unique");
});

test("the keyboard can start, cancel and retry analysis without losing focus", async ({ page }) => {
  const gate = await gateEngine(page);
  await openApp(page);

  const action = page.getByTestId("analyze");
  await cell(page, "C2").focus();
  await page.keyboard.press("Tab");
  await expect(action).toBeFocused();
  try {
    await page.keyboard.press("Enter");
    await gate.requested;
    await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(analysisStatus(page)).toContainText("Analysis cancelled");
    await expect(action).toBeFocused();
  } finally {
    gate.release();
  }
  await page.waitForTimeout(1_000);
  await expect(analysisStatus(page)).toContainText("Analysis cancelled");
  await expect(page.locator("[data-verdict='multiple']")).toHaveCount(0);

  await page.keyboard.press("Enter");
  await expect(analysisStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "multiple");
  await expect(action).toBeFocused();
});

test("finishing an analysis leaves the author's new focus and scroll position alone", async ({ page }) => {
  // With the top row in view the status is deliberately below the fold.
  await page.setViewportSize({ width: 360, height: 360 });
  const gate = await gateEngine(page);
  await openApp(page);
  await page.getByTestId("analyze").click();
  await gate.requested;
  const target = cell(page, "A1");
  await target.focus();
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const scroll = await page.evaluate(() => window.scrollY);
  gate.release();

  await expect(analysisStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "multiple");
  await expect(target).toBeFocused();
  await expect(target).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
});

test("checking by keyboard keeps focus during the first worker download and after the verdict", async ({ page }) => {
  const gate = await gateEngine(page);
  await openApp(page);
  await makeUniqueFromExample(page);
  await setMode(page, "Play");
  await playUniqueAnswer(page);

  const action = page.getByTestId("check");
  await cell(page, "C2").focus();
  await page.keyboard.press("Tab");
  await expect(action).toBeFocused();
  try {
    await page.keyboard.press("Enter");
    await gate.requested;
    await expect(checkStatus(page)).toContainText("Checking");
    await expect(action).toBeFocused();
    await expect(action).toBeDisabled();
  } finally {
    gate.release();
  }
  await expect(checkStatus(page)).toContainText("Solved!");
  await expect(action).toBeEnabled();
  await expect(action).toBeFocused();
});

test("changing a Sudoku given while its first search is running discards that solution", async ({ page }) => {
  const gate = await gateEngine(page);
  await openApp(page);
  await page.getByTestId("switch-to-digits").click();
  await setMode(page, "Design");
  const status = analysisStatus(page);
  try {
    await page.getByTestId("analyze").click();
    await gate.requested;
    await expect(status).toContainText("Searching for answers");
    await page.getByTestId("digit-cell-2").click();
    await page.keyboard.press("Delete");
    await expect(status).toContainText("The puzzle changed");
  } finally {
    gate.release();
  }
  await analyze(page, "multiple");
  await expect(page.getByRole("table", { name: /Sudoku answer/ })).toHaveCount(2);
});

test("cancelled Sudoku analysis stays cancelled when switching to another editor", async ({ page }) => {
  const gate = await gateEngine(page);
  await openApp(page);
  await page.getByTestId("switch-to-digits").click();
  await setMode(page, "Design");
  try {
    await page.getByTestId("analyze").click();
    await gate.requested;
    await page.getByTestId("analysis-cancel").click();
    await expect(analysisStatus(page)).toContainText("Analysis cancelled");
    await page.getByTestId("switch-to-grid").click();
  } finally {
    gate.release();
  }
  await page.getByTestId("switch-to-digits").click();
  await expect(analysisStatus(page)).toContainText("Analysis cancelled");
  await analyze(page, "unique");
});
