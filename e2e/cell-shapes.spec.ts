import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  analysisStatus,
  analyze,
  answerModeButton,
  blankBoard,
  board,
  cell,
  checkStatus,
  chooseAnswerMode,
  chooseTool,
  drawShape,
  expectCell,
  exportPuzzle,
  NEW_BOARD_FIELDS,
  openApp,
  openPuzzleData,
  playInFreshBrowser,
  setMode,
  setSideClue,
  side,
} from "./helpers";

// Cell shapes: a shape drawn in one cell gives the shape of the region containing that cell, turned
// by quarter turns but never flipped. Authors draw each one in the shape dialog; the board shows a
// small drawing and a letter, and the shape key below the board shows every lettered shape in full.

type Cells = [number, number][];
const shapeOf = (cells: Cells) => ({ cells, transformations: "rotations" as const });

const T: Cells = [
  [0, 0],
  [1, 0],
  [2, 0],
  [1, 1],
];
/** The issue's asymmetric tetromino, and its mirror image. */
const S: Cells = [
  [0, 0],
  [1, 0],
  [1, 1],
  [2, 1],
];
const Z: Cells = [
  [1, 0],
  [2, 0],
  [0, 1],
  [1, 1],
];
const L3: Cells = [
  [0, 0],
  [0, 1],
  [1, 1],
];
const LINE3: Cells = [
  [0, 0],
  [0, 1],
  [0, 2],
];
const L4: Cells = [
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 2],
];

/** A version 7 borders puzzle with only the given clues. */
function bordersPuzzle(
  width: number,
  height: number,
  clues: { holes?: number[]; shapes?: [number, Cells][]; areas?: [number, number][]; differences?: [number, number, number][] },
): Record<string, unknown> {
  return {
    version: 7,
    title: "Cell shapes",
    width,
    height,
    answerMode: "borders",
    holes: clues.holes ?? [],
    colors: [],
    edges: [],
    relations: [],
    areas: clues.areas ?? [],
    differences: clues.differences ?? [],
    shapes: (clues.shapes ?? []).map(([id, cells]) => [id, shapeOf(cells)]),
    rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
  };
}

/** A version 6 borders puzzle as an older copy of the app saved it. */
const OLDER = {
  version: 6,
  title: "Older sizes",
  width: 3,
  height: 2,
  answerMode: "borders",
  holes: [],
  colors: [],
  edges: [[0, 1, "open"]],
  relations: [],
  areas: [[0, 4]],
  differences: [[2, 5, 0]],
  rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
};

const announcer = (page: Page): Locator => page.getByTestId("announcer");
const clueEditor = (page: Page, name: string): Locator => page.getByRole("dialog", { name: `Shape at ${name}` });
const badges = (page: Page): Locator => board(page).getByTestId("shape-badge");
const badgeAt = (page: Page, id: number): Locator =>
  board(page).locator(`[data-testid="shape-badge"][data-cell="${id}"]`);
const keyEntries = (page: Page): Locator => page.getByTestId("shape-key-entry");
const keyEntry = (page: Page, letter: string): Locator =>
  page.locator(`[data-testid="shape-key-entry"][data-letter="${letter}"]`);

/** A cell of the open shape dialog's template, counted from 0 right and down, as files store it. */
function templateCell(dialog: Locator, x: number, y: number): Locator {
  return dialog.getByRole("button", { name: `Row ${y + 1}, column ${x + 1}`, exact: true });
}

async function chooseShapeTool(page: Page): Promise<void> {
  const tool = page.locator("label.tool", { hasText: "Cell shape" });
  await tool.click();
  await expect(tool.locator("input")).toBeChecked();
}

/** Draws a cell's shape from scratch by clicking template cells, and uses it. */
async function drawCellShape(page: Page, name: string, cells: Cells, open: () => Promise<void>): Promise<void> {
  await open();
  const dialog = clueEditor(page, name);
  await expect(dialog).toBeVisible();
  const clear = dialog.getByRole("button", { name: "Clear" });
  if (await clear.isEnabled()) await clear.click();
  for (const [x, y] of cells) {
    await templateCell(dialog, x, y).click();
    await expect(templateCell(dialog, x, y)).toHaveAttribute("aria-pressed", "true");
  }
  await dialog.getByTestId("use-shape").click();
  await expect(dialog).toHaveCount(0);
}

/** Opens a puzzle under its own title and waits for that one, so a second case never reads the first. */
let opened = 0;
async function openCase(page: Page, puzzle: Record<string, unknown>): Promise<void> {
  opened += 1;
  const title = `Case ${opened}`;
  await page.getByTestId("file-input").setInputFiles({
    name: "case.logic-grid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...puzzle, title })),
  });
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await setMode(page, "Design");
}

const T_TEXT = "4 cells, 3 columns by 2 rows; row 1: columns 1–3; row 2: column 2";

async function expectSolved(page: Page): Promise<void> {
  await expect(checkStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "good", { timeout: 20_000 });
  await expect(page.getByTestId("solved-badge")).toBeVisible();
}

test("an author draws, inspects, changes and removes a cell's shape, apart from the region shape rule", async ({ page }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");
  await expect(page.getByTestId("shape-clue-summary")).toContainText("None yet.");
  await expect(page.getByTestId("legend-shape")).toBeVisible();
  await chooseShapeTool(page);

  // The dialog starts empty, names the cell, and refuses an empty drawing.
  await cell(page, "A1").click();
  const dialog = clueEditor(page, "A1");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("The region containing A1 must match this shape");
  await expect(dialog.getByTestId("remove-shape-clue")).toHaveCount(0);
  // Use shape is marked unavailable but still answers, so the refusal can explain itself.
  await expect(dialog.getByTestId("use-shape")).toHaveAttribute("aria-disabled", "true");
  await dialog.getByTestId("use-shape").click({ force: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("shape-status")).toHaveText("Draw at least one cell.");
  await expect(dialog.getByTestId("shape-status")).toHaveClass(/verdict--bad/);
  for (const [x, y] of T) await templateCell(dialog, x, y).click();
  await expect(dialog.getByTestId("shape-status")).toHaveText("4 cells, all connected.");
  await dialog.getByTestId("use-shape").click();
  await expect(dialog).toHaveCount(0);
  await expect(announcer(page)).toHaveText("Set shape at A1 (4 cells)");
  await expectCell(page, "A1", `shape clue; its region is shape A, ${T_TEXT}`);
  await expect(badgeAt(page, 0)).toHaveAttribute("data-letter", "A");
  await expect(page.getByTestId("shape-clue-summary")).toContainText("1 cell with 1 different shape");

  // The whole-board rule stays separate: it has its own controls and is still unset.
  await expect(page.getByTestId("draw-shape")).toBeVisible();
  await expect(page.getByTestId("shape-rule")).toHaveCount(1);
  await expect(keyEntry(page, "A")).toContainText("At A1.");

  // A turned copy of the same shape shares its letter; the mirror image of S gets a new one.
  await drawCellShape(page, "C2", [[1, 0], [0, 1], [1, 1], [2, 1]], () => cell(page, "C2").click());
  await expect(badgeAt(page, 5)).toHaveAttribute("data-letter", "A");
  await expect(keyEntries(page)).toHaveCount(1);
  await expect(keyEntry(page, "A")).toContainText("At A1 and C2.");
  await drawCellShape(page, "B2", S, () => cell(page, "B2").click());
  await drawCellShape(page, "C1", Z, () => cell(page, "C1").click());
  // Letters follow reading order, so C1 takes B and B2 takes C.
  await expect(badgeAt(page, 2)).toHaveAttribute("data-letter", "B");
  await expect(badgeAt(page, 4)).toHaveAttribute("data-letter", "C");
  await expect(keyEntry(page, "B").getByTestId("shape-mirror")).toBeVisible();
  await expect(page.getByTestId("shape-clue-summary")).toContainText("4 cells with 3 different shapes");

  // Reopening shows the drawing; Cancel and Escape keep it; Start from copies another shape.
  await cell(page, "C1").click();
  await expect(templateCell(clueEditor(page, "C1"), 1, 0)).toBeFocused();
  await expect(templateCell(clueEditor(page, "C1"), 1, 0)).toHaveAttribute("aria-pressed", "true");
  await clueEditor(page, "C1").getByRole("button", { name: "Cancel" }).click();
  await expect(announcer(page)).toHaveText("Shape at C1 unchanged");
  await cell(page, "C1").click();
  await page.keyboard.press("Escape");
  await expect(clueEditor(page, "C1")).toHaveCount(0);
  await cell(page, "C1").click();
  await clueEditor(page, "C1").getByTestId("shape-preset").filter({ hasText: "Shape A" }).click();
  await clueEditor(page, "C1").getByTestId("use-shape").click();
  await expect(announcer(page)).toHaveText("Change shape at C1 (4 cells)");
  await expect(badgeAt(page, 2)).toHaveAttribute("data-letter", "A");

  // Remove takes the clue off; Delete with the tool takes another; undo brings each back.
  await cell(page, "B2").click();
  await clueEditor(page, "B2").getByTestId("remove-shape-clue").click();
  await expect(announcer(page)).toHaveText("Remove shape from B2");
  await cell(page, "C2").focus();
  await page.keyboard.press("Delete");
  await expect(announcer(page)).toHaveText("Remove shape from C2");
  await expect(badges(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Undo: Remove shape from C2" }).click();
  await page.getByRole("button", { name: "Undo: Remove shape from B2" }).click();
  await expect(badges(page)).toHaveCount(4);
  await expect(badgeAt(page, 4)).toHaveAttribute("data-letter", "B");
  await page.getByRole("button", { name: "Undo: Change shape at C1 (4 cells)" }).click();
  await expect(badgeAt(page, 2)).toHaveAttribute("data-letter", "B");

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({
    ...NEW_BOARD_FIELDS,
    answerMode: "borders",
    shapes: [
      [0, shapeOf(T)],
      [2, shapeOf(Z)],
      [4, shapeOf(S)],
      [5, shapeOf([[1, 0], [0, 1], [1, 1], [2, 1]])],
    ],
    rules: { regionShape: null },
  });
});

test("the keyboard opens, draws, saves and erases a cell's shape, and H chooses the tool", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");

  await cell(page, "B1").focus();
  await page.keyboard.press("s");
  const dialog = clueEditor(page, "B1");
  await expect(dialog).toBeVisible();
  // The first template cell has focus; the arrows move and Space fills.
  await expect(templateCell(dialog, 0, 0)).toBeFocused();
  for (const key of ["Space", "ArrowRight", "Space", "ArrowRight", "Space", "ArrowLeft", "ArrowDown", "Space"]) {
    await page.keyboard.press(key);
  }
  for (const [x, y] of T) await expect(templateCell(dialog, x, y)).toHaveAttribute("aria-pressed", "true");
  await dialog.getByTestId("use-shape").focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(cell(page, "B1")).toBeFocused();
  await expect(announcer(page)).toHaveText("Set shape at B1 (4 cells)");

  // I reads the clue in full without opening anything.
  await page.keyboard.press("i");
  await expect(announcer(page)).toHaveText(`B1: its region is shape A, ${T_TEXT}. Turns are allowed, flips are not.`);
  await expect(keyEntry(page, "A")).toHaveClass(/is-lit/);
  await expect(board(page).getByTestId("shape-ring")).toHaveCount(1);

  await page.keyboard.press("h");
  await expect(announcer(page)).toHaveText("Cell tool: Cell shape");
  await expect(page.getByRole("checkbox", { name: "Cell shape" })).toBeChecked();
  await cell(page, "B1").focus();
  await page.keyboard.press("Delete");
  await expect(announcer(page)).toHaveText("Remove shape from B1");
  await expect(badges(page)).toHaveCount(0);
  await expect(page.getByTestId("shape-key")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(badges(page)).toHaveCount(1);
});

test("in Both, a fixed color, an area size and a shape share a cell and are erased separately", async ({ page }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Both");
  await chooseTool(page, "Blue clue");
  await cell(page, "A1").click();
  await cell(page, "A1").press("a");
  await page.getByTestId("area-input").fill("4");
  await page.keyboard.press("Enter");
  await drawCellShape(page, "A1", T, () => cell(page, "A1").press("s"));
  await expectCell(page, "A1", `blue clue; its region has 4 cells; its region is shape A, ${T_TEXT}`);
  await expect(board(page).locator('[data-testid="area-tag"][data-cell="0"]')).toBeVisible();
  await expect(badgeAt(page, 0)).toBeVisible();

  // The three marks do not overlap: the number on top, the color mark beside it, the shape below.
  const tag = (await board(page).locator('[data-testid="area-tag"][data-cell="0"]').boundingBox())!;
  const badge = (await badgeAt(page, 0).boundingBox())!;
  expect(tag.y + tag.height).toBeLessThan(badge.y);

  await chooseTool(page, "Erase");
  await cell(page, "A1").click();
  await expectCell(page, "A1", `no color clue; its region has 4 cells; its region is shape A, ${T_TEXT}`);
  await page.locator("label.tool", { hasText: "Area size" }).click();
  await cell(page, "A1").focus();
  await page.keyboard.press("Delete");
  await expect(announcer(page)).toHaveText("Remove area size 4 from A1");
  await chooseShapeTool(page);
  await cell(page, "A1").focus();
  await page.keyboard.press("Delete");
  await expect(announcer(page)).toHaveText("Remove shape from A1");
  await expectCell(page, "A1", "no clue");
  for (const label of ["Remove shape from A1", "Remove area size 4 from A1", "Clear A1"]) {
    await page.getByRole("button", { name: `Undo: ${label}` }).click();
  }
  await expectCell(page, "A1", `blue clue; its region has 4 cells; its region is shape A, ${T_TEXT}`);

  // Colors cannot use shapes: switching warns, removes them, and undo restores them.
  await answerModeButton(page, "Colors").click();
  const confirm = page.getByTestId("confirm-dialog");
  await expect(confirm).toContainText("1 cell shape clue");
  await confirm.getByRole("button", { name: "Switch and remove" }).click();
  await expect(badges(page)).toHaveCount(0);
  await expect(page.locator("label.tool", { hasText: "Cell shape" })).toHaveCount(0);
  await cell(page, "A1").press("h");
  await expect(announcer(page)).toHaveText("Cell shape is not used when players answer with colors only");
  await page.getByRole("button", { name: "Undo: Switch to colors only" }).click();
  await expect(badgeAt(page, 0)).toHaveAttribute("data-letter", "A");

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({
    ...NEW_BOARD_FIELDS,
    answerMode: "both",
    colors: [[0, "blue"]],
    areas: [[0, 4]],
    shapes: [[0, shapeOf(T)]],
  });
});

test("shapes stay on their cells through resizing, cutting and undo", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");
  await chooseShapeTool(page);
  await drawCellShape(page, "C1", L3, () => cell(page, "C1").click());
  await drawCellShape(page, "B2", LINE3, () => cell(page, "B2").click());

  await page.getByRole("button", { name: "Increase columns" }).click();
  await expect(badgeAt(page, 2)).toHaveAttribute("data-letter", "A");
  await expect(badgeAt(page, 5)).toHaveAttribute("data-letter", "B");
  await expectCell(page, "D1", "no clue");
  await page.getByRole("button", { name: "Decrease rows" }).click();
  await page.getByRole("button", { name: "Resize and remove" }).click();
  await expect(badges(page)).toHaveCount(1);
  await page.getByRole("button", { name: /^Undo: Resize board to 4 × 1/ }).click();
  await expect(badges(page)).toHaveCount(2);

  // Cutting removes the shape; the tool explains a hole; undo restores both.
  await page.locator("label.tool", { hasText: "Cut / restore" }).click();
  await cell(page, "B2").click();
  await expectCell(page, "B2", "cut out");
  await expect(badges(page)).toHaveCount(1);
  await chooseShapeTool(page);
  await cell(page, "B2").click();
  await expect(clueEditor(page, "B2")).toHaveCount(0);
  await expect(announcer(page)).toHaveText("B2 is cut out. Use Cut / restore to bring it back.");
  await page.getByRole("button", { name: "Undo: Cut out B2" }).click();
  await expect(badgeAt(page, 5)).toHaveAttribute("data-letter", "B");
});

test("an older file and its draft keep their version until a shape is added, and undo returns to it", async ({ page }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, OLDER);
  // Play marks and the older version survive a reload.
  await page.getByTestId("region-tool-teal").click();
  await cell(page, "A1").click();
  await page.reload();
  await expect(board(page)).toBeVisible();
  await expectCell(page, "A1", "painted teal; its region has 4 cells");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(OLDER);

  await setMode(page, "Design");
  await chooseShapeTool(page);
  await drawCellShape(page, "A1", T, () => cell(page, "A1").click());
  expect((await exportPuzzle(page, testInfo)).json).toEqual({ ...OLDER, version: 7, shapes: [[0, shapeOf(T)]] });
  await page.reload();
  await expect(badgeAt(page, 0)).toHaveAttribute("data-letter", "A");
  // Edit history does not survive a reload, so removing the shape keeps version 7.
  await chooseShapeTool(page);
  await cell(page, "A1").click();
  await clueEditor(page, "A1").getByTestId("remove-shape-clue").click();
  expect((await exportPuzzle(page, testInfo)).json).toEqual({ ...OLDER, version: 7, shapes: [] });
});

test("before a reload, undo takes an older file back to its version", async ({ page }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, OLDER);
  await setMode(page, "Design");
  await chooseShapeTool(page);
  await drawCellShape(page, "B2", L3, () => cell(page, "B2").click());
  await expect(page.getByTestId("shape-clue-warning")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo: Set shape at B2 (3 cells)" }).click();
  expect((await exportPuzzle(page, testInfo)).json).toEqual(OLDER);
});

test("a badge never takes a tap meant for its cell, and the side below it still takes taps", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Both");
  await chooseShapeTool(page);
  await drawCellShape(page, "A1", T, () => cell(page, "A1").click());
  // Crowd the side under the badge with every side clue.
  await setSideClue(page, "A1", "A2", "border");
  await side(page, "A1", "A2").press("s");
  await side(page, "A1", "A2").press("g");
  await page.getByTestId("difference-input").fill("2");
  await page.keyboard.press("Enter");

  const box = (await badgeAt(page, 0).boundingBox())!;
  const hit = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.getAttribute("aria-label") ?? null,
    [box.x + box.width / 2, box.y + box.height / 2] as const,
  );
  expect(hit).toMatch(/^Cell A1:/);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(clueEditor(page, "A1")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(side(page, "A1", "A2")).toHaveAccessibleName(/^Side A1–A2: fixed border; same color; area difference 2/);

  await setMode(page, "Play");
  const played = (await badgeAt(page, 0).boundingBox())!;
  await page.mouse.click(played.x + played.width / 2, played.y + played.height / 2);
  await expectCell(page, "A1", `blue; its region is shape A, ${T_TEXT}`);
});

// ----- Play: reading a shape never changes a mark, and solving works by paint and by borders -----

test("a player reads shapes from the key and with I, and solves by painting", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, bordersPuzzle(3, 2, { shapes: [[0, T]] }));
  await expectCell(page, "A1", `no color needed; its region is shape A, ${T_TEXT}`);
  await expect(page.getByTestId("legend-shape")).toBeVisible();
  await expect(keyEntry(page, "A").getByTestId("shape-turns")).toBeVisible();
  await expect(page.locator(".rules-list")).toContainText("lettered shape");

  // Showing the shape on the board changes no mark and leaves the stroke tools alone.
  await page.getByTestId("region-tool-teal").click();
  await keyEntry(page, "A").getByTestId("show-shape").click();
  await expect(keyEntry(page, "A").getByTestId("show-shape")).toHaveAttribute("aria-pressed", "true");
  await expect(board(page).locator('[data-testid="shape-ring"][data-cell="0"]')).toBeVisible();
  await cell(page, "B2").focus();
  await page.keyboard.press("i");
  await expect(announcer(page)).toHaveText("B2 has no shape clue");
  await cell(page, "A1").focus();
  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("A1: its region is shape A");
  await expect(page.getByTestId("play-progress")).toContainText("0 borders drawn");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await keyEntry(page, "A").getByTestId("show-shape").click();
  await expect(board(page).getByTestId("shape-ring")).toHaveCount(0);

  for (const name of ["A1", "B1", "C1", "B2"]) await cell(page, name).click();
  await page.getByTestId("region-tool-blue").click();
  await cell(page, "A2").click();
  await cell(page, "C2").click();
  await expectSolved(page);
});

test("a saved puzzle opens in a fresh browser, is solved by drawing borders, and stays legible in comparisons", async ({ page, browser }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");
  await chooseShapeTool(page);
  await drawCellShape(page, "B1", T, () => cell(page, "B1").click());
  // Either orientation of the T contains B1, so the comparison shows two answers, badge and all.
  await analyze(page, "multiple");
  await expect(analysisStatus(page)).toBeVisible();
  const witnesses = page.locator(".witnesses").getByTestId("shape-badge");
  await expect(witnesses).toHaveCount(2);
  await drawCellShape(page, "A1", T, () => cell(page, "A1").click());
  await analyze(page, "unique");
  await expect(badges(page)).toHaveCount(2);

  const { file, json } = await exportPuzzle(page, testInfo);
  expect(json).toEqual({
    ...bordersPuzzle(3, 2, {}),
    title: "Untitled puzzle",
    ...NEW_BOARD_FIELDS,
    shapes: [[0, shapeOf(T)], [1, shapeOf(T)]],
  });
  await playInFreshBrowser(browser, file, async (player) => {
    await expect(badges(player)).toHaveCount(2);
    for (const [first, second] of [
      ["A1", "A2"],
      ["A2", "B2"],
      ["B2", "C2"],
      ["C1", "C2"],
    ] as const) {
      await side(player, first, second).click();
    }
    await expectSolved(player);
  });
});

test("in Both, a player colors cells and draws borders around a shape on a run board", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, {
    ...bordersPuzzle(3, 2, { shapes: [[0, T]] }),
    answerMode: "both",
    colors: [[0, "blue"]],
    rules: { alternate: false, regionSize: null, regionShape: null, runs: { ink: "blue", rows: [[3], [1]], columns: [null, null, null] } },
  });
  await expectCell(page, "A1", `ink, fixed; its region is shape A, ${T_TEXT}`);
  for (const name of ["B1", "C1", "B2"]) await cell(page, name).click();
  await side(page, "A1", "A2").click();
  await expect(side(page, "A1", "A2")).toHaveAccessibleName(/^Side A1–A2: border/);
  await expect(badgeAt(page, 0)).toBeVisible();
});

// ----- The acceptance cases, which need the engine to read version 7 -----

test("one T on three by two: A1 is unique, B1 allows both orientations, both clues agree", async ({ page }) => {
  await openApp(page);
  await openCase(page, bordersPuzzle(3, 2, { areas: [[0, 4]] }));
  await analyze(page, "multiple");
  await openCase(page, bordersPuzzle(3, 2, { shapes: [[0, T]] }));
  await analyze(page, "unique");
  await openCase(page, bordersPuzzle(3, 2, { shapes: [[1, T]] }));
  await analyze(page, "multiple");
  await openCase(page, bordersPuzzle(3, 2, { shapes: [[0, T], [1, T]] }));
  await analyze(page, "unique");
});

test("an asymmetric shape at A1 is unique and its mirror image has no answer", async ({ page }) => {
  await openApp(page);
  await openCase(page, bordersPuzzle(3, 2, { shapes: [[0, S]] }));
  await analyze(page, "unique");
  await openCase(page, bordersPuzzle(3, 2, { shapes: [[0, Z]] }));
  await analyze(page, "none");
  await expect(page.getByTestId("shape-clue-warning")).toContainText("No turn of shape A at A1 fits");
});

test("two Ls around the gap are unique, either alone is not, and an L at C1 has no answer", async ({ page }) => {
  await openApp(page);
  const cases: [[number, Cells][], "unique" | "multiple" | "none"][] = [
    [[[0, L3], [5, L3]], "unique"],
    [[[0, L3]], "multiple"],
    [[[5, L3]], "multiple"],
    [[[0, L3], [2, L3]], "none"],
    // A straight three at C2 leaves two answers that differ only on A3–B3.
    [[[0, L3], [5, LINE3]], "multiple"],
  ];
  for (const [shapes, verdict] of cases) {
    await openCase(page, bordersPuzzle(3, 3, { holes: [4], shapes }));
    await analyze(page, verdict);
  }
});

test("four clues of four kinds on four by three leave one partition", async ({ page }) => {
  await openApp(page);
  const clues = {
    holes: [5],
    shapes: [
      [0, L3],
      [7, L4],
    ] as [number, Cells][],
    areas: [[9, 3]] as [number, number][],
    differences: [[2, 6, 1]] as [number, number, number][],
  };
  await openCase(page, bordersPuzzle(4, 3, clues));
  await analyze(page, "unique");
  await expect(badges(page)).toHaveCount(2);
  // Mirroring the second template leaves none.
  const mirrored: Cells = [
    [1, 0],
    [1, 1],
    [1, 2],
    [0, 2],
  ];
  await openCase(page, bordersPuzzle(4, 3, { ...clues, shapes: [[0, L3], [7, mirrored]] }));
  await analyze(page, "none");
});

test("a touch tap opens a cell's shape and taps draw it", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Touch needs the phone project.");
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");
  await chooseShapeTool(page);
  await cell(page, "A2").tap();
  const dialog = clueEditor(page, "A2");
  await expect(dialog).toBeVisible();
  for (const [x, y] of L3) await templateCell(dialog, x, y).tap();
  for (const [x, y] of L3) await expect(templateCell(dialog, x, y)).toHaveAttribute("aria-pressed", "true");
  await dialog.getByTestId("use-shape").tap();
  await expect(badgeAt(page, 3)).toHaveAttribute("data-letter", "A");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("the region shape rule still has its own editor while cells carry shapes", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");
  await chooseShapeTool(page);
  await drawCellShape(page, "A1", T, () => cell(page, "A1").click());
  await drawShape(page, [
    [0, 0],
    [1, 0],
    [2, 0],
  ]);
  await expect(page.getByTestId("shape-clue-warning")).toContainText("differs from the region shape");
  // A cell's dialog offers the region shape as a starting point.
  await cell(page, "A1").click();
  await clueEditor(page, "A1").getByTestId("shape-preset").filter({ hasText: "Region shape" }).click();
  await clueEditor(page, "A1").getByTestId("use-shape").click();
  await expect(page.getByTestId("shape-clue-warning")).toHaveCount(0);
});
