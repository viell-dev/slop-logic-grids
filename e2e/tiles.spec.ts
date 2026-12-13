import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  analysisStatus,
  analyze,
  blankBoard,
  board,
  cell,
  checkStatus,
  chooseAnswerMode,
  expectCell,
  exportPuzzle,
  openApp,
  openPuzzleData,
  playInFreshBrowser,
  readFixture,
  setMode,
} from "./helpers";

// Tile puzzles around the board: turning tiles on with a warning, the palette and clue editors,
// fixed tiles, gated tools and shortcuts, analysis with tile names, play tools, automatic checks,
// drafts, and an author's file solved in a fresh browser. The board's own drawing and strokes are
// covered in tile-board.spec.ts.

interface TileCase {
  name: string;
  puzzle: Record<string, unknown>;
  status: "unique" | "multiple" | "none" | "inconclusive";
}

const tileCases = readFixture<TileCase[]>("tiles.json");

function tileCase(name: string): TileCase {
  const found = tileCases.find((item) => item.name === name);
  if (found === undefined) throw new Error(`No tile fixture named ${name}`);
  return structuredClone(found);
}

const TWIN_ROWS = [
  [
    [1, "W"],
    [1, "W"],
  ],
  [
    [1, "A"],
    [1, "B"],
  ],
];
const TWIN_COLUMNS = [
  [
    [1, "W"],
    [1, "A"],
  ],
  [[1, "B"]],
  [[1, "W"]],
];

function clueEditor(page: Page): Locator {
  return page.getByRole("dialog", { name: "Tile clues" });
}

function paletteEditor(page: Page): Locator {
  return page.getByRole("dialog", { name: "Tile palette" });
}

function tileInput(page: Page, axis: "row" | "column", index: number): Locator {
  return page.getByTestId(`tile-input-${axis}-${index}`);
}

async function chooseTile(page: Page, tool: string): Promise<void> {
  await page.getByTestId(`tile-tool-${tool}`).check();
  await expect(page.getByTestId(`tile-tool-${tool}`)).toBeChecked();
}

/** Types every clue in order, rows then columns, moving on with Enter, and saves from the last. */
async function typeTileClues(page: Page, rows: readonly string[], columns: readonly string[]): Promise<void> {
  await expect(tileInput(page, "row", 0)).toBeFocused();
  for (const text of [...rows, ...columns]) {
    if (text === "") await page.keyboard.press("Delete");
    else await page.keyboard.type(text);
    await page.keyboard.press("Enter");
  }
  await expect(clueEditor(page).getByTestId("save-tile-clues")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(clueEditor(page)).toHaveCount(0);
}

/** Activates a control by keyboard, including one marked aria-disabled that explains itself instead. */
async function press(page: Page, control: Locator): Promise<void> {
  await control.focus();
  await page.keyboard.press("Enter");
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** Starts a fully clued three by two tile puzzle from a blank board, the issue's first example. */
async function authorTwin(page: Page): Promise<void> {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Colors");
  await page.getByTestId("tiles-switch").check();
  await expect(page.getByTestId("confirm-dialog")).toHaveCount(0);
  await expect(page.getByTestId("tile-summary")).toContainText("0 of 5 lines have clues");
  await page.getByTestId("edit-tile-clues").click();
  await expect(clueEditor(page)).toBeVisible();
  await expectNoHorizontalScroll(page);
  // Lowercase letters and runs written together are read too.
  await typeTileClues(page, ["1W 1W", "1a1b"], ["1W 1A", "B", "1W"]);
  await expect(page.getByTestId("announcer")).toHaveText("Change 5 tile clues");
  await expect(page.getByTestId("tile-summary")).toContainText("Every line has a clue");
}

test("an author builds the three by two example, compares variants and a fresh player solves the file", async ({
  page,
  browser,
}, testInfo) => {
  await authorTwin(page);
  await analyze(page, "unique");

  // Swap A and B in just the columns: there is no answer.
  await board(page).getByTestId("run-column-0").click();
  await expect(clueEditor(page)).toBeVisible();
  await expect(tileInput(page, "column", 0)).toBeFocused();
  await page.keyboard.type("1W 1B");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.type("1A");
  await page.keyboard.press("Control+Enter");
  await expect(clueEditor(page)).toHaveCount(0);
  await expect(page.getByTestId("announcer")).toHaveText("Change 2 tile clues");
  await expect(analysisStatus(page)).toContainText("The puzzle changed");
  await analyze(page, "none");
  await expect(analysisStatus(page)).toBeVisible();
  await page.getByRole("button", { name: /^Undo: Change 2 tile clues/ }).click();
  await analyze(page, "unique");

  // Without the column clues, the rows allow three second rows; the witnesses name the tiles.
  await page.getByTestId("edit-tile-clues").click();
  for (const index of [0, 1, 2]) {
    await tileInput(page, "column", index).fill("");
  }
  await clueEditor(page).getByTestId("save-tile-clues").click();
  await analyze(page, "multiple");
  await expect(page.getByTestId("differences")).toContainText(/Tile [AB]|Background/);
  await expect(page.getByTestId("analysis-tile-key")).toContainText("W");
  await page.getByRole("button", { name: /^Undo: Change 3 tile clues/ }).click();

  const { file, json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({
    version: 10,
    answerMode: "colors",
    colors: [],
    relations: [],
    counts: [],
    chains: [],
    rules: { alternate: false, runs: null },
    tileRuns: {
      background: "#161820",
      tiles: [
        { id: "W", kind: "solid", ink: 1 },
        { id: "A", kind: "rising", top: 2, bottom: 3 },
        { id: "B", kind: "falling", top: 2, bottom: 3 },
      ],
      fixed: [],
      rows: TWIN_ROWS,
      columns: TWIN_COLUMNS,
    },
  });

  await playInFreshBrowser(browser, file, async (player) => {
    // Opening a puzzle never checks or solves it.
    await expect(player.getByTestId("solved-badge")).toHaveCount(0);
    await expect(checkStatus(player).locator("[data-verdict]")).toHaveCount(0);
    await expect(player.getByTestId("tile-toolbar")).toBeVisible();
    await chooseTile(player, "W");
    await cell(player, "A1").click();
    await cell(player, "C1").click();
    await chooseTile(player, "A");
    await cell(player, "A2").click();
    await expect(player.getByTestId("solved-badge")).toHaveCount(0);
    await chooseTile(player, "B");
    await cell(player, "B2").click();
    // Blank cells are background once every line is clued, so the last tile finishes the puzzle.
    await expect(player.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });
    await expect(player.getByTestId("play-progress")).toHaveText("4 of 6 cells marked · 4 tiles");

    await player.getByTestId("tile-undo").click();
    await expect(player.getByTestId("solved-badge")).toHaveCount(0);
    await expectCell(player, "B2", "undecided");
    await player.getByTestId("tile-redo").click();
    await expect(player.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });

    // A wrong tile is only explained when the player asks.
    await chooseTile(player, "A");
    await cell(player, "C2").click();
    await expect(player.getByTestId("solved-badge")).toHaveCount(0);
    await expect(checkStatus(player).locator("[data-verdict]")).toHaveCount(0);
    await player.getByTestId("check").click();
    await expect(checkStatus(player).locator("[data-verdict]")).toHaveAttribute("data-verdict", "bad", { timeout: 20_000 });
    await expect(checkStatus(player)).toContainText("read as background");
  });
});

test("the palette keeps every value when inks are repainted or reversed and protects what is in use", async ({ page }) => {
  await authorTwin(page);
  // A fixed tile, placed with the picker beside the cell tools.
  await page.getByTestId("fixed-tile-B").check();
  await expect(page.getByRole("radio", { name: "Fixed tile" })).toBeChecked();
  await cell(page, "B2").click();
  await expectCell(page, "B2", "fixed tile B");
  await page.getByTestId("fixed-tile-background").check();
  await cell(page, "C2").click();
  await expectCell(page, "C2", "fixed background");
  await cell(page, "C2").click();
  await expectCell(page, "C2", "no fixed tile");
  await analyze(page, "unique");

  await page.getByTestId("edit-palette").click();
  const dialog = paletteEditor(page);
  await expect(dialog).toBeVisible();
  await expectNoHorizontalScroll(page);
  // Tiles in clues or fixed cells, and the inks they use, cannot be removed.
  await expect(dialog.getByTestId("remove-tile-A")).toHaveAttribute("aria-disabled", "true");
  await expect(dialog.getByTestId("palette-tile-B")).toContainText("Used in 2 clues and 1 fixed cell");
  await press(page, dialog.getByTestId("remove-tile-A"));
  await expect(dialog.getByTestId("palette-tile-A")).toBeVisible();
  await expect(dialog.getByTestId("remove-ink-2")).toHaveAttribute("aria-disabled", "true");

  // A new tile can be removed again before it is used.
  await dialog.getByTestId("add-tile").click();
  await expect(dialog.getByTestId("palette-tile-C")).toBeVisible();
  await dialog.getByTestId("tile-C-kind-falling").click();
  await expect(dialog.getByTestId("tile-C-top")).toBeVisible();
  await dialog.getByTestId("remove-tile-C").click();
  await expect(dialog.getByTestId("palette-tile-C")).toHaveCount(0);

  // Reverse A's inks and repaint ink 2.
  await dialog.getByTestId("tile-A-swap").click();
  await dialog.getByTestId("palette-ink-2-color").fill("#aa0044");
  await dialog.getByTestId("save-palette").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("announcer")).toHaveText("Change the tile palette (2 changes)");
  await analyze(page, "unique");
  await expectCell(page, "B2", "fixed tile B");

  // Identical colors make tiles look alike, and the dialog says players tell them apart by letter.
  await page.getByTestId("edit-palette").click();
  await expect(dialog.getByTestId("palette-lookalike")).toHaveCount(0);
  await dialog.getByTestId("palette-ink-3-color").fill("#aa0044");
  await expect(dialog.getByTestId("palette-lookalike")).toContainText("Tiles A and B look the same");
  await dialog.getByTestId("palette-ink-1-color").fill("#aa0044");
  await expect(dialog.getByTestId("palette-lookalike")).toContainText("Tiles W, A and B look the same");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("announcer")).toHaveText("Tile palette unchanged");

  await page.getByRole("button", { name: /^Undo: Change the tile palette/ }).click();
  await page.getByTestId("edit-palette").click();
  await expect(dialog.getByTestId("tile-A-top")).toHaveValue("2");
  await expect(dialog.getByTestId("palette-ink-2-color")).toHaveValue("#187ea8");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("turning tiles on warns about two-color clues, and color tools and shortcuts give way to tiles", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Both");
  await page.locator("label.tool", { hasText: "Blue clue" }).click();
  await cell(page, "A1").click();
  await expectCell(page, "A1", "blue clue");
  await page.getByRole("switch", { name: /Alternating colors/ }).check();

  // The switch waits for the confirmation, so it is clicked rather than checked.
  await page.getByTestId("tiles-switch").click();
  const confirm = page.getByTestId("confirm-dialog");
  await expect(confirm).toContainText("Turn multicolor tiles on?");
  await expect(confirm).toContainText("1 fixed color clue");
  await expect(confirm).toContainText("the alternating colors rule");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("tiles-switch")).not.toBeChecked();
  await expect(page.getByTestId("announcer")).toHaveText("Tiles unchanged");
  await expectCell(page, "A1", "blue clue");

  await page.getByTestId("tiles-switch").click();
  await confirm.getByRole("button", { name: "Use tiles and remove" }).click();
  await expect(page.getByTestId("tiles-switch")).toBeChecked();
  await expect(page.getByTestId("announcer")).toHaveText("Turn multicolor tiles on");

  // Colors, alternation, runs, counts and paths are gone; borders and their tools stay in Both.
  await expect(page.getByRole("radio", { name: "Blue clue" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Same color" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Border / open" })).toHaveCount(1);
  await expect(page.getByRole("switch", { name: /Alternating colors/ })).toHaveCount(0);
  await expect(page.getByTestId("runs-setting")).toHaveCount(0);
  await expect(page.getByTestId("count-setting")).toHaveCount(0);
  await expect(page.getByTestId("chain-setting")).toHaveCount(0);
  await expect(page.getByTestId("answer-mode-description")).toHaveText(
    "Players give every cell a tile or background and draw borders between regions.",
  );

  await cell(page, "B1").focus();
  await page.keyboard.press("6");
  await expect(page.getByTestId("announcer")).toHaveText("Same color is not used with tiles");
  await page.keyboard.press("b");
  await expect(page.getByTestId("announcer")).toHaveText(/This puzzle uses tiles/);
  await page.keyboard.press("c");
  await expect(page.getByTestId("announcer")).toHaveText("Color counts are not used with tiles.");
  await page.keyboard.press("p");
  await expect(page.getByTestId("announcer")).toHaveText("Path conditions are not used with tiles.");
  await page.keyboard.press("3");
  await expect(page.getByRole("radio", { name: "Cut / restore" })).toBeChecked();
  // The brackets choose the next fixed tile and the tool that places it.
  await page.keyboard.press("]");
  await expect(page.getByTestId("announcer")).toHaveText("Fixed tile: Tile A");
  await expect(page.getByRole("radio", { name: "Fixed tile" })).toBeChecked();
  await page.keyboard.press("Space");
  await expectCell(page, "B1", "fixed tile A");
  await page.keyboard.press("Delete");
  await expectCell(page, "B1", "no fixed tile");

  // In play, digits choose tiles, 0 background and E the eraser; tool controls never mark a cell.
  await setMode(page, "Play");
  await page.keyboard.press("2");
  await expect(page.getByTestId("tile-tool-A")).toBeChecked();
  await page.keyboard.press("0");
  await expect(page.getByTestId("tile-tool-background")).toBeChecked();
  await page.keyboard.press("e");
  await expect(page.getByTestId("tile-tool-erase")).toBeChecked();
  await chooseTile(page, "B");
  await expect(board(page).getByTestId("tile-mark")).toHaveCount(0);

  await setMode(page, "Design");
  await page.getByTestId("tiles-switch").click();
  await expect(confirm).toContainText("Turn multicolor tiles off?");
  await confirm.getByRole("button", { name: "Turn off and remove" }).click();
  await expect(page.getByRole("radio", { name: "Blue clue" })).toHaveCount(1);
  await page.getByRole("button", { name: /^Undo: Turn multicolor tiles off/ }).click();
  await expect(page.getByTestId("tiles-switch")).toBeChecked();
});

test("the clue editor copies rows to columns and replaces tiles, and keeps impossible clues", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 5, 5);
  await chooseAnswerMode(page, "Colors");
  await page.getByTestId("tiles-switch").check();
  await page.getByTestId("edit-tile-clues").click();
  // Acceptance case 2: the rows and columns take the same five clues.
  await typeTileClues(page, ["1A 1B", "1B 1A", "1W", "1A 1A", "1B 1B"], ["", "", "", "", ""]);
  await page.getByTestId("edit-tile-clues").click();
  await clueEditor(page).getByTestId("copy-rows-to-columns").click();
  await expect(clueEditor(page).getByTestId("tile-clue-note")).toHaveText("Copied 5 row clues to the columns.");
  await expect(tileInput(page, "column", 3)).toHaveValue("1A 1A");
  await clueEditor(page).getByTestId("save-tile-clues").click();
  await analyze(page, "unique");

  // Every B replaced with A gives 16 answers.
  await page.getByTestId("edit-tile-clues").click();
  await clueEditor(page).getByTestId("replace-from").selectOption("B");
  await clueEditor(page).getByTestId("replace-to").selectOption("A");
  await clueEditor(page).getByTestId("replace-tile").click();
  await expect(clueEditor(page).getByTestId("tile-clue-note")).toHaveText("Replaced tile B with A in 6 clues.");
  await expect(tileInput(page, "row", 0)).toHaveValue("1A 1A");
  await clueEditor(page).getByTestId("save-tile-clues").click();
  await analyze(page, "multiple");

  // An unknown tile is refused; a clue that cannot fit is kept, with a warning.
  await page.getByTestId("edit-tile-clues").click();
  await tileInput(page, "row", 0).fill("1Q");
  await expect(page.getByTestId("tile-status-row-0")).toHaveText(/There is no tile Q/);
  await press(page, clueEditor(page).getByTestId("save-tile-clues"));
  await expect(clueEditor(page)).toBeVisible();
  await expect(clueEditor(page).getByRole("alert")).toContainText("Row 1 needs fixing");
  await tileInput(page, "row", 0).fill("3W 3W");
  await expect(page.getByTestId("tile-status-row-0")).toHaveText(/Needs 7, has 5/);
  await clueEditor(page).getByTestId("save-tile-clues").click();
  await expect(page.getByTestId("tile-warning")).toContainText("Row 1");
  await analyze(page, "none");
});

test("shared acceptance cases analyze as expected in the browser", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  for (const name of [
    "Three by two, A and B swapped in the columns",
    "Five by five, first two column clues swapped",
    "Row of three, 1A 1B with the middle fixed to background",
    "Row of three without the middle, 2A",
  ]) {
    const { puzzle, status } = tileCase(name);
    await openPuzzleData(page, puzzle);
    await setMode(page, "Design");
    await analyze(page, status);
    if (status === "multiple") await expect(page.getByTestId("differences")).toContainText("Tile");
  }
});

test("a draft keeps tiles across a reload without claiming the puzzle solved", async ({ page }) => {
  await authorTwin(page);
  await setMode(page, "Play");
  for (const [tool, names] of [
    ["W", ["A1", "C1"]],
    ["A", ["A2"]],
    ["B", ["B2"]],
  ] as const) {
    await chooseTile(page, tool);
    for (const name of names) await cell(page, name).click();
  }
  await expect(page.getByTestId("solved-badge")).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expectCell(page, "B2", "tile B");
  await expect(page.getByTestId("tile-toolbar")).toBeVisible();
  await expect(page.getByTestId("solved-badge")).toHaveCount(0);
  await page.getByTestId("check").click();
  await expect(checkStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "good", { timeout: 20_000 });
  await expect(checkStatus(page)).toContainText("2 blank cells were read as background");
});

for (const [width, scheme] of [
  [360, "dark"],
  [1280, "light"],
] as const) {
  test(`the tile editors and play tools fit at ${width} pixels in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.emulateMedia({ colorScheme: scheme });
    await authorTwin(page);
    await page.getByTestId("edit-palette").click();
    await expect(paletteEditor(page)).toBeVisible();
    await expectNoHorizontalScroll(page);
    const box = await paletteEditor(page).boundingBox();
    expect(box !== null && box.x >= 0 && box.x + box.width <= width).toBe(true);
    await page.keyboard.press("Escape");
    await setMode(page, "Play");
    await expect(page.getByTestId("tile-toolbar")).toBeVisible();
    await expectNoHorizontalScroll(page);
    for (const tool of ["W", "A", "B", "background", "erase"]) {
      await expect(page.getByTestId(`tile-tool-${tool}`)).toBeVisible();
    }
  });
}
