import { expect, test, type Page } from "@playwright/test";
import { analysisStatus, analyze, cell, exportPuzzle, fixturePath, openApp, setMode } from "./helpers";

const digitCell = (page: Page, cell: number) => page.getByTestId(`digit-cell-${cell}`);
const digits = (page: Page) => page.getByTestId("switch-to-digits").click();
const other = (page: Page) => page.getByTestId("switch-to-grid").click();

test("the entire number pad fits with the board at phone, landscape and desktop widths", async ({ page }) => {
  await openApp(page);
  await digits(page);
  for (const [width, height] of [[360, 820], [800, 360], [1024, 768], [1100, 820], [1200, 820], [1280, 820]] as const) {
    await page.setViewportSize({ width, height });
    const board = await page.getByTestId("digit-board").boundingBox();
    const pad = await page.getByTestId("digit-pad").boundingBox();
    if (!board || !pad) throw new Error("Missing Sudoku board or number pad");
    const bottom = Math.max(board.y + board.height, pad.y + pad.height);
    // Short landscape screens can scroll the header away.
    const top = height < 400 ? Math.min(board.y, pad.y) : 0;
    const viewport = `Board and pad at ${width} × ${height}`;
    expect(bottom - top, viewport).toBeLessThanOrEqual(height);
    expect(pad.x + pad.width, viewport).toBeLessThanOrEqual(width);
    expect(pad.x >= board.x + board.width || pad.y >= board.y + board.height, viewport).toBe(true);
  }
});

test("pasting starts a fresh attempt and design undo brings the previous entries back", async ({ page }) => {
  await openApp(page);
  await digits(page);
  await digitCell(page, 0).click();
  await page.keyboard.press("3");
  await setMode(page, "Design");
  await page.getByTestId("digit-paste").fill(".2...41..12...4.");
  await page.getByTestId("digit-paste-apply").click();
  await setMode(page, "Play");
  await expect(page.getByRole("gridcell")).toHaveCount(16);
  await expect(digitCell(page, 0)).toHaveText("");
  await setMode(page, "Design");
  await page.getByTestId("digit-undo").click();
  await setMode(page, "Play");
  await expect(digitCell(page, 0)).toHaveText("3");
  const notes = page.getByTestId("digit-notes");
  await notes.click();
  await expect(notes).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("file-input").setInputFiles(fixturePath("../examples/four-corners.logic-grid.json"));
  await expect(notes).toHaveAttribute("aria-pressed", "false");
  await expect(digitCell(page, 0)).toHaveText("");
});

test("the two drafts retain their marks and only the active editor responds to shortcuts", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openApp(page);
  await page.getByLabel("Puzzle title").fill("My other board");
  await setMode(page, "Play");
  await cell(page, "B1").click();
  await digits(page);
  await expect(page.getByRole("gridcell")).toHaveCount(81);
  await expect(digitCell(page, 80)).toHaveAccessibleName(/I9/);
  await digitCell(page, 80).click();
  await page.keyboard.press("4");
  await expect(digitCell(page, 80)).toHaveText("4");
  await other(page);
  await expect(cell(page, "B1")).toHaveAccessibleName(/blue/);
  await setMode(page, "Design");

  // The inactive editor must neither consume undo nor lose the previous edit.
  await digits(page);
  await digitCell(page, 80).click();
  await page.keyboard.press("Control+z");
  await expect(digitCell(page, 80)).toHaveText("");
  await page.keyboard.press("4");
  await page.reload();
  await expect(digitCell(page, 80)).toHaveText("4");
  await other(page);
  await expect(page.getByLabel("Puzzle title")).toHaveValue("My other board");
  await setMode(page, "Play");
  await expect(cell(page, "B1")).toHaveAccessibleName(/blue/);
  await page.reload();
  await expect(cell(page, "B1")).toHaveAccessibleName(/blue/);
  await expect(page.getByTestId("digit-board")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("files switch editors in either direction and a malformed import leaves the last digit intact", async ({ page }, testInfo) => {
  await openApp(page);
  const input = page.getByTestId("file-input");
  await input.setInputFiles(fixturePath("../examples/four-corners.logic-grid.json"));
  await expect(page.getByRole("gridcell")).toHaveCount(16);
  await digitCell(page, 0).click();
  await page.keyboard.press("1");
  await expect(digitCell(page, 0)).toHaveText("1");
  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toEqual({
    version: 11,
    title: "Four corners",
    width: 4,
    height: 4,
    givens: [[1, 2], [5, 4], [6, 1], [9, 1], [10, 2], [14, 4]],
    rules: { boxes: { width: 2, height: 2 } },
  });
  await input.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...(json as object), solution: [] })),
  });
  await expect(page.getByText(/current puzzle is unchanged/).first()).toBeVisible();
  await expect(digitCell(page, 0)).toHaveText("1");
  await input.setInputFiles(fixturePath("unique.json"));
  await expect(page.getByTestId("digit-board")).toHaveCount(0);
  await expect(page.getByTestId("notice-info")).toContainText("Opened “One answer");
  await setMode(page, "Design");
  await analyze(page, "unique");
  await digits(page);
  await expect(digitCell(page, 0)).toHaveText("1");
  await expect(page.getByTestId("file-input")).toHaveCount(1);
});

test("a draft switch cancels the old search and the returning board uses the current layout", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await openApp(page);
  const requested = page.waitForRequest("**/*.wasm");
  let release!: () => void;
  const paused = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/*.wasm", async (route) => {
    await paused;
    await route.continue();
  });
  try {
    await page.getByTestId("analyze").click();
    await requested;
    await digits(page);
    await expect(page.getByTestId("digit-board")).toBeVisible();
  } finally {
    release();
  }
  await page.setViewportSize({ width: 1280, height: 820 });
  await other(page);
  await expect(page.locator("#board-controls-slot").getByTestId("analyze")).toBeVisible();
  await expect(analysisStatus(page)).toContainText("Analysis cancelled");
  await analyze(page, "multiple");
  await digits(page);
  await page.setViewportSize({ width: 360, height: 820 });
  await other(page);
  await expect(page.locator("#board-controls-slot").getByTestId("analyze")).toHaveCount(0);
  await expect(page.getByTestId("analyze")).toBeVisible();
  await expect(analysisStatus(page)).toContainText("More than one");
});

async function delayFileRead(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const read = File.prototype.text;
    File.prototype.text = async function () {
      const data = await read.call(this);
      if (this.name === "unique.json") {
        document.documentElement.dataset.reading = "yes";
        await new Promise<void>((resolve) => window.addEventListener("release-file", () => resolve(), { once: true }));
      }
      return data;
    };
  });
}

test("changing drafts invalidates a file read in progress", async ({ page }) => {
  await delayFileRead(page);
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles(fixturePath("unique.json"));
  await expect(page.locator("html")).toHaveAttribute("data-reading", "yes");
  await digits(page);
  await expect(page.getByTestId("digit-board")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("release-file")));
  await other(page);
  await expect(page.getByLabel("Puzzle title")).toHaveValue("Groups of three");
});

test("adding digits supersedes a pending file and preserves an unclued shading layer", async ({ page }) => {
  await delayFileRead(page);
  await openApp(page);
  await page.getByTestId("new-puzzle").click();
  await page.getByTestId("starter-picture").check();
  await page.getByTestId("start-puzzle").click();
  await page.getByLabel("Puzzle title").fill("My empty picture");
  await page.getByTestId("file-input").setInputFiles(fixturePath("unique.json"));
  await expect(page.locator("html")).toHaveAttribute("data-reading", "yes");
  await page.getByTestId("add-digits").click();
  await page.evaluate(() => window.dispatchEvent(new Event("release-file")));
  await page.getByTestId("start-puzzle").click();
  await expect(page.getByTestId("digit-title")).toHaveValue("My empty picture");
  await setMode(page, "Play");
  await page.getByTestId("digit-shade-tool").click();
  await digitCell(page, 0).click();
  await setMode(page, "Design");
  const undo = page.getByTestId("digit-undo");
  const before = await undo.getAttribute("aria-label");
  await page.getByTestId("edit-digit-runs").click();
  await page.getByTestId("save-digit-runs").click();
  await expect(undo).toHaveAttribute("aria-label", before!);
  await setMode(page, "Play");
  await expect(digitCell(page, 0)).toHaveAttribute("data-shade", "shaded");
  await other(page);
  await expect(page.getByLabel("Puzzle title")).toHaveValue("My empty picture");
});
