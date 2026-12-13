import { expect, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const fixturePath = (name: string): string => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

export function readFixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(fixturePath(name), "utf8")) as T;
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Expected file fields for a new board. Keep imported puzzles and upgrades pinned to their own versions. */
export const NEW_BOARD_FIELDS = {
  version: 10,
  areas: [],
  differences: [],
  shapes: [],
  counts: [],
  chains: [],
  tileRuns: null,
} as const;

/** Opens the app with empty storage; each Playwright test already gets a fresh browser context. */
export async function openApp(page: Page): Promise<void> {
  await page.goto("./");
  await expect(board(page)).toBeVisible();
}

export function board(page: Page): Locator {
  return page.getByRole("group", { name: /board, \d+ columns? by \d+ rows?$/ });
}

/** A board cell by its coordinate, e.g. `A1`. */
export function cell(page: Page, name: string): Locator {
  return board(page).getByRole("button", { name: new RegExp(`^Cell ${escape(name)}:`) });
}

/** The shared side between two cells, e.g. `side(page, "A1", "B1")`. */
export function side(page: Page, first: string, second: string): Locator {
  return board(page).getByRole("button", { name: new RegExp(`^Side ${escape(first)}–${escape(second)}:`) });
}

export async function expectCell(page: Page, name: string, state: string): Promise<void> {
  await expect(cell(page, name)).toHaveAccessibleName(`Cell ${name}: ${state}`);
}

export async function expectSide(page: Page, first: string, second: string, state: string): Promise<void> {
  await expect(side(page, first, second)).toHaveAccessibleName(`Side ${first}–${second}: ${state}`);
}

export function analysisStatus(page: Page): Locator {
  return page.getByTestId("analysis-status");
}

export async function analyze(page: Page, verdict: "unique" | "multiple" | "none" | "inconclusive"): Promise<void> {
  await page.getByTestId("analyze").click();
  await expect(analysisStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", verdict, { timeout: 20_000 });
}

export type ToolName =
  | "Blue clue"
  | "Yellow clue"
  | "Cut / restore"
  | "Erase"
  | "Border / open"
  | "Same color"
  | "Different colors"
  | "Area difference"
  | "Clear side";

export async function chooseTool(page: Page, name: ToolName): Promise<void> {
  await page.locator("label.tool", { hasText: name }).click();
  await expect(page.getByRole("radio", { name })).toBeChecked();
}

export type AnswerModeName = "Colors" | "Borders" | "Both";

export function answerModeButton(page: Page, name: AnswerModeName): Locator {
  return page.getByRole("group", { name: "Players answer with" }).getByRole("button", { name, exact: true });
}

/** Chooses an answer mode that removes nothing, so no confirmation is expected. */
export async function chooseAnswerMode(page: Page, name: AnswerModeName): Promise<void> {
  await answerModeButton(page, name).click();
  await expect(answerModeButton(page, name)).toHaveAttribute("aria-pressed", "true");
}

export async function setMode(page: Page, mode: "Design" | "Play"): Promise<void> {
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: mode }).click();
  await expect(page.getByRole("group", { name: "Mode" }).getByRole("button", { name: mode })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
}

/**
 * Clicks a side until its fixed design clue reads as wanted (sides cycle: none → border → open →
 * none). Other clues on the side, such as a relation or a size difference, are left as they are.
 */
export async function setSideClue(page: Page, first: string, second: string, wanted: "border" | "open" | null): Promise<void> {
  const prefix = `Side ${first}–${second}: `;
  const fixedOf = (name: string | null): "border" | "open" | null => {
    const status = name?.startsWith(prefix) ? name.slice(prefix.length) : "";
    return status.startsWith("fixed border") ? "border" : status.startsWith("fixed open") ? "open" : null;
  };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (fixedOf(await side(page, first, second).getAttribute("aria-label")) === wanted) return;
    await side(page, first, second).click();
  }
  const fixed = new RegExp(`^${escape(prefix)}fixed (border|open)`);
  if (wanted === null) await expect(side(page, first, second)).not.toHaveAccessibleName(fixed);
  else await expect(side(page, first, second)).toHaveAccessibleName(new RegExp(`^${escape(prefix)}fixed ${wanted}`));
}

/** Turns the worked example into the unique acceptance case by fixing A1–B1 open. */
export async function makeUniqueFromExample(page: Page): Promise<void> {
  await setSideClue(page, "A1", "B1", "open");
}

/** Plays the known unique answer: a checkerboard with regions A1 B1 A2 and C1 B2 C2. */
export async function playUniqueAnswer(page: Page): Promise<void> {
  const clicks: [string, number][] = [
    ["B1", 2],
    ["C1", 1],
    ["A2", 2],
    ["B2", 1],
    ["C2", 2],
  ];
  for (const [name, count] of clicks) {
    for (let index = 0; index < count; index += 1) await cell(page, name).click();
  }
  for (const [first, second] of [
    ["B1", "C1"],
    ["B1", "B2"],
    ["A2", "B2"],
  ] as const) {
    await side(page, first, second).click();
    await expectSide(page, first, second, "border");
  }
}

export function checkStatus(page: Page): Locator {
  return page.getByTestId("check-status");
}

/** Starts a blank board of the given size, stepping the board size one cell at a time. */
export async function blankBoard(page: Page, width: number, height: number): Promise<void> {
  await page.getByRole("button", { name: "Blank board" }).click();
  for (const [label, wanted] of [
    ["columns", width],
    ["rows", height],
  ] as const) {
    const value = page.getByTestId(label);
    for (let step = 0; step < 8; step += 1) {
      const now = Number(await value.getAttribute("aria-valuenow"));
      if (now === wanted) break;
      await page.getByRole("button", { name: `${now < wanted ? "Increase" : "Decrease"} ${label}` }).click();
      await expect(value).not.toHaveAttribute("aria-valuenow", String(now));
    }
    await expect(value).toHaveAttribute("aria-valuenow", String(wanted));
  }
}

/** Saves the puzzle file and reads back what was written. */
export async function exportPuzzle(page: Page, testInfo: TestInfo): Promise<{ file: string; json: unknown }> {
  const downloading = page.waitForEvent("download");
  await page.getByTestId("export").click();
  const download = await downloading;
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  return { file, json: JSON.parse(await readFile(file, "utf8")) as unknown };
}

/** Opens a saved file in a separate browser context, which shares no storage with the author's. */
export async function playInFreshBrowser(
  browser: Browser,
  file: string,
  play: (player: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext();
  try {
    const player = await context.newPage();
    await openApp(player);
    await player.getByTestId("file-input").setInputFiles(file);
    await expect(player.getByTestId("notice-info")).toContainText("You are in play mode");
    await play(player);
  } finally {
    await context.close();
  }
}

/** Opens puzzle data as a file, which starts play with a fresh attempt. */
export async function openPuzzleData(page: Page, puzzle: unknown): Promise<void> {
  await page.getByTestId("file-input").setInputFiles({
    name: "puzzle.logic-grid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(puzzle)),
  });
  await expect(page.getByTestId("notice-info")).toContainText("Opened");
}

export function shapeEditor(page: Page): Locator {
  return page.getByRole("dialog", { name: "Region shape" });
}

/** A cell of the region shape template, counted from 0 right and down, as files store it. */
export function templateCell(page: Page, x: number, y: number): Locator {
  return shapeEditor(page).getByRole("button", { name: `Row ${y + 1}, column ${x + 1}`, exact: true });
}

/** Draws a template from scratch with single clicks and uses it. */
export async function drawShape(page: Page, cells: readonly (readonly [number, number])[]): Promise<void> {
  await page.getByTestId("draw-shape").or(page.getByTestId("edit-shape")).click();
  await expect(shapeEditor(page)).toBeVisible();
  const clear = shapeEditor(page).getByRole("button", { name: "Clear" });
  if (await clear.isEnabled()) await clear.click();
  for (const [x, y] of cells) {
    await templateCell(page, x, y).click();
    await expect(templateCell(page, x, y)).toHaveAttribute("aria-pressed", "true");
  }
  await shapeEditor(page).getByTestId("use-shape").click();
  await expect(shapeEditor(page)).toHaveCount(0);
}

/** The center of an element, in page coordinates. */
async function centerOf(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (box === null) throw new Error("The target has no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Presses the first target and drags through the others, by mouse or, on touch screens, by finger,
 * as when drawing a path on a dialog's own board.
 */
export async function dragThrough(page: Page, targets: readonly Locator[], touch: boolean): Promise<void> {
  const points = [];
  for (const target of targets) points.push(await centerOf(target));
  if (!touch) {
    await page.mouse.move(points[0]!.x, points[0]!.y);
    await page.mouse.down();
    for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 6 });
    await page.mouse.up();
    return;
  }
  const session = await page.context().newCDPSession(page);
  const touchAt = (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: point === undefined ? [] : [{ x: Math.round(point.x), y: Math.round(point.y), id: 1 }],
    });
  await touchAt("touchStart", points[0]);
  let previous = points[0]!;
  for (const point of points.slice(1)) {
    for (let step = 1; step <= 6; step += 1) {
      await touchAt("touchMove", {
        x: previous.x + ((point.x - previous.x) * step) / 6,
        y: previous.y + ((point.y - previous.y) * step) / 6,
      });
    }
    previous = point;
  }
  await touchAt("touchEnd");
  await session.detach();
}
