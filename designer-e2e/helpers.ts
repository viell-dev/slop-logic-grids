import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** Desktop sizes from a small laptop to a 4K monitor; the designer must not cap itself to any of them. */
export const DESKTOP_SIZES: Size[] = [
  { width: 1024, height: 700 },
  { width: 1440, height: 900 },
  { width: 2560, height: 1440 },
  { width: 3840, height: 2160 },
];

/**
 * Removes the File System Access pickers so Save downloads a file and Open uses the file input. Both are the
 * designer's documented fallbacks and the only routes a test can drive without native dialogs.
 */
export async function usePlainFiles(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    for (const name of ["showOpenFilePicker", "showSaveFilePicker"]) {
      Object.defineProperty(window, name, { value: undefined, configurable: true, writable: true });
    }
  });
}

export async function openDesigner(page: Page): Promise<void> {
  await usePlainFiles(page.context());
  await page.goto("./");
  await expect(page.getByRole("textbox", { name: "Design title" })).toBeVisible();
  await expect(stage(page)).toBeVisible();
}

export const stage = (page: Page) => page.getByRole("main");
export const status = (page: Page) => page.locator("footer.status");
export const saveState = (page: Page) => page.locator("footer .save");
export const notice = (page: Page) => page.locator("footer").getByRole("status");

export async function chooseTool(
  page: Page,
  name: "Select" | "Text" | "Fill" | "Border" | "Region" | "Grid" | "Hand",
): Promise<void> {
  const button = page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name: new RegExp(`^${name} \\(`) });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

export async function showSide(page: Page, side: "Start" | "End"): Promise<void> {
  const radio = page.getByRole("radiogroup", { name: "Drawing" }).getByRole("radio", { name: side });
  await radio.click();
  await expect(radio).toHaveAttribute("aria-checked", "true");
}

/** Creates a new design through the New dialog on a clean page. */
export async function newDesign(page: Page, cols: number, rows: number): Promise<void> {
  await page.getByRole("button", { name: "New", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New design" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Columns").fill(String(cols));
  await dialog.getByLabel("Rows").fill(String(rows));
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();
  const facts = page.getByRole("complementary", { name: "Inspector" });
  await expect(facts.locator("dt", { hasText: "Base width" }).locator("+ dd")).toHaveText(String(cols));
  await expect(facts.locator("dt", { hasText: "Base height" }).locator("+ dd")).toHaveText(String(rows));
  await waitForStableGrid(page, cols, rows);
}

export async function setTitle(page: Page, title: string): Promise<void> {
  const input = page.getByRole("textbox", { name: "Design title" });
  await input.click();
  await input.press("Control+A");
  await page.keyboard.type(title);
  await page.keyboard.press("Enter");
  await expect(input).toHaveValue(title);
}

export async function typeRules(page: Page, text: string): Promise<void> {
  const rules = page.getByRole("textbox", { name: "Rules" });
  await rules.click();
  await page.keyboard.type(text);
  await expect(rules).toHaveValue(text);
}

// ---- Grid geometry ---------------------------------------------------------------------------------------------

/** The grid's on-screen rectangle. Cell (c, r) spans [left + c * cell, left + (c + 1) * cell). */
export type Grid = { left: number; top: number; cellW: number; cellH: number; cols: number; rows: number };

export async function measureGrid(page: Page, cols: number, rows: number): Promise<Grid> {
  const box = await stage(page).getByTestId("grid").boundingBox();
  if (!box) throw new Error(`No ${cols}×${rows} grid outline found in the stage.`);
  return { left: box.x, top: box.y, cellW: box.width / cols, cellH: box.height / rows, cols, rows };
}

/** Waits until fitting and layout have settled, so later pointer positions are measured on the final layout. */
export async function waitForStableGrid(page: Page, cols: number, rows: number): Promise<Grid> {
  let previous = "";
  let grid: Grid | null = null;
  await expect
    .poll(async () => {
      grid = await measureGrid(page, cols, rows).catch(() => null);
      const now = JSON.stringify(grid);
      const stable = grid !== null && now === previous;
      previous = now;
      return stable;
    })
    .toBe(true);
  return grid!;
}

/** A screen point at cell-unit coordinates (x across, y down) from the grid's top-left corner. */
export const at = (grid: Grid, x: number, y: number): Point => ({
  x: grid.left + x * grid.cellW,
  y: grid.top + y * grid.cellH,
});

/** Whether every point lies on the part of the sheet the canvas shows, where the mouse can reach it. */
export async function onCanvas(page: Page, points: Point[]): Promise<boolean> {
  const box = (await page.getByTestId("drawing-canvas").boundingBox())!;
  return points.every(({ x, y }) => x >= box.x && y >= box.y && x <= box.x + box.width && y <= box.y + box.height);
}

/** Zooms out until this many cells beyond every side of an unspaced grid are within reach of the mouse. */
export async function zoomOutTo(page: Page, cols: number, rows: number, reach: number): Promise<Grid> {
  let grid = await waitForStableGrid(page, cols, rows);
  const corners = () => [at(grid, -reach, -reach), at(grid, cols + reach, rows + reach)];
  for (let step = 0; step < 8 && !(await onCanvas(page, corners())); step++) {
    await page.getByRole("button", { name: "Zoom out", exact: true }).click();
    grid = await waitForStableGrid(page, cols, rows);
  }
  expect(await onCanvas(page, corners()), `${reach} cells around the grid are on the canvas`).toBe(true);
  return grid;
}

/** Presses at the first point, moves through the rest in small real mouse steps, and releases. */
export async function drag(page: Page, points: Point[], options: { alt?: boolean } = {}): Promise<void> {
  const [first, ...rest] = points;
  if (!first) return;
  await page.mouse.move(first.x, first.y);
  if (options.alt) await page.keyboard.down("Alt");
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(point.x, point.y, { steps: 8 });
  await page.mouse.up();
  if (options.alt) await page.keyboard.up("Alt");
}

// ---- Files -----------------------------------------------------------------------------------------------------

/** A version 3 file, the only version Save writes. */
export type SavedDesign = {
  format: string;
  version: number;
  title: string;
  rules: string;
  grid: { kind: "square"; cols: number; rows: number; layout: SavedLayout };
  start: SavedDrawing;
  end: SavedDrawing | null;
};
export type SavedLayout = {
  gap: number;
  added: string[];
  removed: string[];
  /** Extra space at single boundaries, keyed by boundary: 0 lies before the first cell, 1 between it and the second. */
  columnGaps?: Record<string, number>;
  rowGaps?: Record<string, number>;
};
export type SavedDrawing = {
  fills: Record<string, string>;
  borders: Record<string, { color: string; width: number }>;
  labels: { id: string; x: number; y: number; text: string; color: string; size: number }[];
  regions: { cells: string[]; color: string }[];
  diagonals: Record<string, { direction: "/" | "\\"; color: string; width: number }>;
};

/** Clicks Save and returns the downloaded file's path, text and parsed content. */
export async function save(page: Page, path: string): Promise<{ text: string; design: SavedDesign; name: string }> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Save", exact: true }).click(),
  ]);
  await download.saveAs(path);
  const text = await readFile(path, "utf8");
  await expect(saveState(page)).toHaveText(/^Saved · /);
  return { text, design: JSON.parse(text) as SavedDesign, name: download.suggestedFilename() };
}

/** Opens a file through the Open button's file input. Set `confirm` to answer a discard prompt. */
export async function open(page: Page, path: string, confirm?: boolean): Promise<void> {
  if (confirm !== undefined) page.once("dialog", (dialog) => void (confirm ? dialog.accept() : dialog.dismiss()));
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Open", exact: true }).click(),
  ]);
  await chooser.setFiles(path);
}

export async function writeText(path: string, text: string): Promise<string> {
  await writeFile(path, text, "utf8");
  return path;
}

/** A fresh browser context, with no state shared with the page that saved the file. */
export async function freshPage(
  browser: Browser,
  viewport: Size,
  baseURL: string | undefined,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport, acceptDownloads: true, baseURL });
  return { context, page: await context.newPage() };
}
