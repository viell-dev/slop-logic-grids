import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  analyze,
  answerModeButton,
  cell,
  checkStatus,
  chooseAnswerMode,
  chooseTool,
  expectCell,
  expectSide,
  openApp,
  readFixture,
  setMode,
  setSideClue,
  side,
  type AnswerModeName,
} from "./helpers";

interface ModeExample {
  name: string;
  puzzle: { title: string; answerMode: "colors" | "borders" | "both" } & Record<string, unknown>;
  status: "none" | "unique" | "multiple";
}

/** The shared answer-mode examples, which the native and WebAssembly tests also read. */
const examples = readFixture<ModeExample[]>("modes.json");

function examplePuzzle(title: string): ModeExample["puzzle"] {
  const found = examples.find((example) => example.puzzle.title === title);
  if (found === undefined) throw new Error(`modes.json has no puzzle titled ${title}`);
  return found.puzzle;
}

const MODE_BUTTON: Record<ModeExample["puzzle"]["answerMode"], AnswerModeName> = {
  colors: "Colors",
  borders: "Borders",
  both: "Both",
};

/** A draft captured after a short session in the first prototype. */
const DRAFT_KEY = "logic-grids.draft.v1";
const OLD_DRAFT =
  '{"format":1,"puzzle":{"version":1,"title":"Old draft","width":3,"height":2,"holes":[],"colors":[[0,"blue"]],"edges":[[0,1,"open"],[0,3,"open"]],"rules":{"alternate":true,"regionSize":3}},"attempt":{"colors":[[1,"yellow"],[2,"blue"]],"borders":[[1,2]]},"mode":"play"}';

/** Starts a blank board of the given size from the worked example's 3 × 2. */
async function blankBoard(page: Page, width: number, height: number): Promise<void> {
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

async function exportPuzzle(page: Page, testInfo: TestInfo): Promise<{ file: string; json: unknown }> {
  const downloading = page.waitForEvent("download");
  await page.getByTestId("export").click();
  const download = await downloading;
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  return { file, json: JSON.parse(await readFile(file, "utf8")) as unknown };
}

/** Opens a saved file in a separate browser context, which shares no storage with the author's. */
async function playInFreshBrowser(browser: Browser, file: string, play: (player: Page) => Promise<void>): Promise<void> {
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

test("a colors-only puzzle uses same and different clues, and a player solves the shared file", async ({
  page,
  browser,
}, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 1);
  await chooseAnswerMode(page, "Colors");
  await expect(page.getByTestId("answer-mode-description")).toContainText("Players color every cell");

  // Only the tools and rules that colors use remain.
  await expect(page.getByRole("radio", { name: "Border / open" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: /Fixed region size/ })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: /Alternating colors/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Same color" })).toBeChecked();

  await page.getByLabel("Puzzle title").fill("Row of three");
  await chooseTool(page, "Blue clue");
  await cell(page, "A1").click();
  await side(page, "A1", "B1").click();
  await expectSide(page, "A1", "B1", "same color");
  await chooseTool(page, "Different colors");
  await side(page, "B1", "C1").click();
  await expectSide(page, "B1", "C1", "different colors");
  await analyze(page, "unique");

  // Without the blue clue there are two colorings, and only cells can differ.
  await chooseTool(page, "Erase");
  await cell(page, "A1").click();
  await analyze(page, "multiple");
  const differences = page.getByTestId("differences");
  await expect(differences.locator("tbody tr")).toHaveCount(3);
  await expect(differences.getByRole("rowheader", { name: /^Side/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo: Clear A1" }).click();
  await expectCell(page, "A1", "blue clue");

  // Alternation contradicts the same-color clue: the editor warns, and analysis finds no answer.
  await page.getByRole("switch", { name: /Alternating colors/ }).check();
  await expect(page.getByTestId("conflict-warning")).toContainText("contradicts 1 same-color clue");
  await analyze(page, "none");
  await page.getByRole("switch", { name: /Alternating colors/ }).uncheck();
  await expect(page.getByTestId("conflict-warning")).toHaveCount(0);

  const { file, json } = await exportPuzzle(page, testInfo);
  expect(json).toEqual(examplePuzzle("Row of three"));

  await playInFreshBrowser(browser, file, async (player) => {
    await expect(player.getByTestId("play-hint")).toHaveText("Tap a cell to cycle blue → yellow → blank.");
    await expect(player.getByTestId("play-progress")).toHaveText("1 of 3 cells colored");
    await expectSide(player, "A1", "B1", "same color");
    await cell(player, "B1").click();
    await cell(player, "C1").click();
    await cell(player, "C1").click();
    await expectCell(player, "C1", "yellow");
    await player.getByTestId("check").click();
    await expect(checkStatus(player)).toContainText("Solved!");
  });
});

test("a borders-only puzzle needs no colors, and a player solves the shared file", async ({ page, browser }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 2, 2);
  await chooseAnswerMode(page, "Borders");

  await expect(page.getByRole("radio", { name: "Blue clue" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Same color" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: /Alternating colors/ })).toHaveCount(0);
  await page.getByRole("switch", { name: /Fixed region size/ }).check();
  await page.getByRole("button", { name: "Decrease cells per region" }).click();
  await expect(page.getByRole("spinbutton", { name: "Cells per region" })).toHaveAttribute("aria-valuenow", "2");
  await page.getByLabel("Puzzle title").fill("Horizontal pairs");

  // Two partitions into pairs; no cell appears among the differences.
  await analyze(page, "multiple");
  const differences = page.getByTestId("differences");
  await expect(differences.getByRole("rowheader", { name: /^Cell/ })).toHaveCount(0);
  await expect(differences.getByRole("rowheader", { name: /^Side/ }).first()).toBeVisible();

  await setSideClue(page, "A1", "B1", "open");
  await analyze(page, "unique");

  const { file, json } = await exportPuzzle(page, testInfo);
  expect(json).toEqual(examplePuzzle("Horizontal pairs"));

  await playInFreshBrowser(browser, file, async (player) => {
    // Players start with the border tool; a tap inside a cell explains where borders go.
    await expect(player.getByTestId("region-tool-border")).toBeChecked();
    await expect(player.getByTestId("play-hint")).toHaveText(/^Border: tap or drag along the lines between cells/);
    await expectCell(player, "A1", "no color needed");
    await cell(player, "A1").click();
    await expect(player.getByTestId("announcer")).toHaveText(/Border works on the lines between cells/);
    await side(player, "A1", "A2").click();
    await side(player, "B1", "B2").click();
    await expect(player.getByTestId("play-progress")).toHaveText("2 borders drawn");
    // The finished answer is recognized without asking, and Check answer still confirms it.
    await expect(checkStatus(player)).toContainText("Solved!");
    await player.getByTestId("check").click();
    await expect(checkStatus(player)).toContainText("Solved!");
  });
});

test("in borders mode a missed side cannot cut a cell until cutting is enabled", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 2, 2);
  await chooseAnswerMode(page, "Borders");
  await setSideClue(page, "A1", "B1", "open");
  await cell(page, "A1").click();
  await expectSide(page, "A1", "B1", "fixed open");
  const cut = page.getByRole("checkbox", { name: "Cut / restore" });
  const toggle = page.locator("label.tool", { hasText: "Cut / restore" });
  await expect(cut).not.toBeChecked();
  await toggle.click();
  await expect(cut).toBeChecked();
  await cell(page, "A1").click();
  await expect(side(page, "A1", "B1")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo: Cut out A1" }).click();
  await expectSide(page, "A1", "B1", "fixed open");
  await toggle.click();
  await expect(cut).not.toBeChecked();
  await cell(page, "A1").click();
  await expectSide(page, "A1", "B1", "fixed open");
  await page.keyboard.press("3");
  await expect(cut).toBeChecked();
  await setMode(page, "Play");
  await setMode(page, "Design");
  await expect(cut).not.toBeChecked();
});

test("one side can carry a color relation and a fixed border at once", async ({ page, browser }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 2, 1);
  await page.getByLabel("Puzzle title").fill("Same across a border");
  await chooseTool(page, "Blue clue");
  await cell(page, "A1").click();
  await chooseTool(page, "Same color");
  await side(page, "A1", "B1").click();
  await expectSide(page, "A1", "B1", "same color");
  await chooseTool(page, "Border / open");
  await side(page, "A1", "B1").click();
  await expectSide(page, "A1", "B1", "fixed border; same color");
  await analyze(page, "unique");

  // Without the fixed border, the two answers differ only on that side.
  await side(page, "A1", "B1").click();
  await side(page, "A1", "B1").click();
  await expectSide(page, "A1", "B1", "same color");
  await expect(page.getByRole("button", { name: "Undo: Remove the fixed open clue from side A1–B1" })).toBeVisible();
  await analyze(page, "multiple");
  const differences = page.getByTestId("differences");
  await expect(differences.locator("tbody tr")).toHaveCount(1);
  await expect(differences.getByRole("rowheader", { name: "Side A1–B1" })).toBeVisible();
  await page.getByRole("button", { name: /^Undo:/ }).click();
  await page.getByRole("button", { name: /^Undo:/ }).click();
  await expectSide(page, "A1", "B1", "fixed border; same color");

  const { file, json } = await exportPuzzle(page, testInfo);
  expect(json).toEqual(examplePuzzle("Same across a border"));

  await playInFreshBrowser(browser, file, async (player) => {
    await expectSide(player, "A1", "B1", "border, fixed; same color");
    await side(player, "A1", "B1").click();
    await expectSide(player, "A1", "B1", "border, fixed; same color");
    await cell(player, "B1").click();
    await player.getByTestId("check").click();
    await expect(checkStatus(player)).toContainText("Solved!");
  });
});

test("changing the answer mode warns before removing clues, and undo restores them", async ({ page }) => {
  // The worked example: A1 blue, A1–A2 fixed open, alternating colors, regions of three.
  await openApp(page);
  await setMode(page, "Play");
  await cell(page, "B1").click();
  await side(page, "B1", "C1").click();
  await setMode(page, "Design");

  const toColors = page.getByRole("dialog", { name: "Switch to colors only?" });
  await answerModeButton(page, "Colors").click();
  await expect(toColors).toBeVisible();
  await expect(toColors.getByRole("listitem")).toHaveText([
    "1 fixed side clue (border or open)",
    "the region size rule (3 cells)",
    "1 border drawn in Play",
  ]);
  await expect(toColors.getByRole("button", { name: "Cancel" })).toBeFocused();
  await toColors.getByRole("button", { name: "Cancel" }).click();
  await expect(toColors).toHaveCount(0);
  await expect(answerModeButton(page, "Both")).toHaveAttribute("aria-pressed", "true");
  await expect(answerModeButton(page, "Colors")).toBeFocused();
  await expectSide(page, "A1", "A2", "fixed open");

  // Escape cancels too.
  await answerModeButton(page, "Colors").click();
  await expect(toColors).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toColors).toHaveCount(0);
  await expect(answerModeButton(page, "Both")).toHaveAttribute("aria-pressed", "true");

  await answerModeButton(page, "Colors").click();
  await toColors.getByRole("button", { name: "Switch and remove" }).click();
  await expect(answerModeButton(page, "Colors")).toHaveAttribute("aria-pressed", "true");
  await expectSide(page, "A1", "A2", "no clue");
  await expect(page.getByRole("switch", { name: /Fixed region size/ })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: /Alternating colors/ })).toBeChecked();
  await setMode(page, "Play");
  await expectCell(page, "B1", "blue");
  await expect(side(page, "B1", "C1")).toHaveCount(0);
  await setMode(page, "Design");

  await page.getByRole("button", { name: "Undo: Switch to colors only" }).click();
  await expect(answerModeButton(page, "Both")).toHaveAttribute("aria-pressed", "true");
  await expectSide(page, "A1", "A2", "fixed open");
  await expect(page.getByRole("spinbutton", { name: "Cells per region" })).toHaveAttribute("aria-valuenow", "3");
  await setMode(page, "Play");
  await expectSide(page, "B1", "C1", "border");
  await setMode(page, "Design");

  // Switching to borders lists the color clues, the relation, the color rule, and the color marks.
  await chooseTool(page, "Same color");
  await side(page, "B1", "C1").click();
  await answerModeButton(page, "Borders").click();
  const toBorders = page.getByRole("dialog", { name: "Switch to borders only?" });
  await expect(toBorders.getByRole("listitem")).toHaveText([
    "1 fixed color clue",
    "1 same or different color clue",
    "the alternating colors rule",
    "1 cell color marked in Play",
  ]);
  await toBorders.getByRole("button", { name: "Switch and remove" }).click();
  await expectCell(page, "A1", "no clue");
  await expectSide(page, "B1", "C1", "no clue");
  await expectSide(page, "A1", "A2", "fixed open");

  // Adding a kind of answer back removes nothing, so it needs no confirmation.
  await chooseAnswerMode(page, "Both");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Same color" })).toBeChecked();
});

test("a draft saved by the first prototype opens unchanged and still exports as version 1", async ({ page }, testInfo) => {
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("seeded") === null) {
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem(key, value);
      }
    },
    [DRAFT_KEY, OLD_DRAFT] as const,
  );
  await openApp(page);
  await expect(page.getByRole("heading", { level: 1, name: "Old draft" })).toBeVisible();
  await expectCell(page, "B1", "yellow");
  await expectCell(page, "C1", "blue");
  await expectSide(page, "B1", "C1", "border");
  await expectSide(page, "A1", "B1", "open, fixed");
  await expect(page.getByTestId("play-progress")).toHaveText("3 of 6 cells colored · 1 border drawn");

  await setMode(page, "Design");
  await expect(answerModeButton(page, "Both")).toHaveAttribute("aria-pressed", "true");
  const old = JSON.parse(OLD_DRAFT) as { puzzle: unknown };
  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toEqual(old.puzzle);
  const stored = await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY);
  expect(JSON.parse(stored ?? "null")).toEqual({ ...old, mode: "design" });
});

test("relation clues follow their cells through resizing, cutouts, undo, and reload", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "Blank board" }).click();
  await chooseTool(page, "Same color");
  await side(page, "B1", "C1").click();
  await chooseTool(page, "Different colors");
  await side(page, "B1", "B2").click();
  await chooseTool(page, "Border / open");
  await side(page, "B1", "B2").click();
  await expectSide(page, "B1", "B2", "fixed border; different colors");

  await page.getByRole("button", { name: "Increase columns" }).click();
  await expectSide(page, "B1", "C1", "same color");
  await expectSide(page, "B1", "B2", "fixed border; different colors");
  await expectSide(page, "C1", "D1", "no clue");

  // Cutting a cell removes the clues on its sides; restoring it does not bring them back, undo does.
  await chooseTool(page, "Cut / restore");
  await cell(page, "B2").click();
  await expect(side(page, "B1", "B2")).toHaveCount(0);
  await cell(page, "B2").click();
  await expectSide(page, "B1", "B2", "no clue");
  await page.getByRole("button", { name: "Undo: Restore B2" }).click();
  await page.getByRole("button", { name: "Undo: Cut out B2" }).click();
  await expectSide(page, "B1", "B2", "fixed border; different colors");

  await page.getByRole("button", { name: "Decrease columns" }).click();
  await page.getByRole("button", { name: "Decrease columns" }).click();
  await expect(side(page, "B1", "C1")).toHaveCount(0);
  await expectSide(page, "B1", "B2", "fixed border; different colors");
  await page.getByRole("button", { name: "Undo: Resize board to 2 × 2" }).click();
  await expectSide(page, "B1", "C1", "same color");

  await page.reload();
  await expectSide(page, "B1", "C1", "same color");
  await expectSide(page, "B1", "B2", "fixed border; different colors");
});

test("the keyboard places, combines, and clears both kinds of side clue", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "Blank board" }).click();
  await cell(page, "A1").focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(side(page, "A1", "B1")).toBeFocused();
  await page.keyboard.press("s");
  await expectSide(page, "A1", "B1", "same color");
  await page.keyboard.press("b");
  await expectSide(page, "A1", "B1", "fixed border; same color");
  await page.keyboard.press("d");
  await expectSide(page, "A1", "B1", "fixed border; different colors");
  await page.keyboard.press("d");
  await expectSide(page, "A1", "B1", "fixed border");
  await page.keyboard.press("s");
  await page.keyboard.press("Delete");
  await expectSide(page, "A1", "B1", "no clue");
  await page.keyboard.press("Control+z");
  await expectSide(page, "A1", "B1", "fixed border; same color");

  // Digits choose side tools, and Space or Enter applies the chosen one.
  await page.keyboard.press("7");
  await expect(page.getByRole("radio", { name: "Different colors" })).toBeChecked();
  await page.keyboard.press("Space");
  await expectSide(page, "A1", "B1", "fixed border; different colors");
  await page.keyboard.press("8");
  await expect(page.getByRole("radio", { name: "Clear side" })).toBeChecked();
  await page.keyboard.press("Enter");
  await expectSide(page, "A1", "B1", "no clue");

  // In a colors-only puzzle, border keys and tools say why they do nothing.
  await chooseAnswerMode(page, "Colors");
  await side(page, "A1", "B1").focus();
  await page.keyboard.press("b");
  await expect(page.getByTestId("announcer")).toHaveText(/need a puzzle where players draw borders/);
  await expectSide(page, "A1", "B1", "no clue");
  await page.keyboard.press("5");
  await expect(page.getByTestId("announcer")).toHaveText(/Border \/ open is not used/);
  await expect(page.getByRole("radio", { name: "Clear side" })).toBeChecked();
  await page.keyboard.press("s");
  await expectSide(page, "A1", "B1", "same color");

  // Players reach a relation clue from a cell; sides without one are not stops.
  await setMode(page, "Play");
  await cell(page, "A1").focus();
  await page.keyboard.press("Shift+ArrowDown");
  await expect(cell(page, "A1")).toBeFocused();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(side(page, "A1", "B1")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("announcer")).toHaveText("Side A1–B1: fixed clue, same color");
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, "B1")).toBeFocused();
  await page.keyboard.press("y");
  await expectCell(page, "B1", "yellow");
});

test("the mode controls and dialog fit a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openApp(page);
  const overflow = (): Promise<number> =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // From the worked example, colors and then borders each remove something; both removes nothing.
  for (const [mode, warns] of [
    ["Colors", true],
    ["Borders", true],
    ["Both", false],
  ] as const) {
    await answerModeButton(page, mode).click();
    if (warns) {
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      expect(await overflow()).toBeLessThanOrEqual(0);
      await dialog.getByRole("button", { name: "Switch and remove" }).click();
    }
    await expect(answerModeButton(page, mode)).toHaveAttribute("aria-pressed", "true");
    expect(await overflow()).toBeLessThanOrEqual(0);
    await setMode(page, "Play");
    expect(await overflow()).toBeLessThanOrEqual(0);
    await setMode(page, "Design");
  }
});

for (const example of examples) {
  test(`the shared mode example "${example.name}" opens and analyzes as expected`, async ({ page }) => {
    await openApp(page);
    await page.getByTestId("file-input").setInputFiles({
      name: "example.logic-grid.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(example.puzzle)),
    });
    await expect(page.getByTestId("notice-info")).toContainText("Opened");
    await setMode(page, "Design");
    await expect(answerModeButton(page, MODE_BUTTON[example.puzzle.answerMode])).toHaveAttribute("aria-pressed", "true");
    await analyze(page, example.status);
  });
}
