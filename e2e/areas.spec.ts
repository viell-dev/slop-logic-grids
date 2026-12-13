import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  analyze,
  answerModeButton,
  blankBoard,
  board,
  cell,
  checkStatus,
  chooseAnswerMode,
  chooseTool,
  expectCell,
  exportPuzzle,
  NEW_BOARD_FIELDS,
  openApp,
  openPuzzleData,
  playInFreshBrowser,
  readFixture,
  setMode,
  setSideClue,
  side,
} from "./helpers";

// Area clues: a number in a cell gives the size of the region containing it. Authors add, change
// and remove one cell's number in a small dialog; players see it fixed over every kind of mark.

interface AreaFixture {
  name: string;
  puzzle: Record<string, unknown> & { title: string; areas: [number, number][] };
  status: "unique" | "multiple" | "none" | "inconclusive";
}

const fixtures = readFixture<AreaFixture[]>("areas.json");

function fixture(name: string): AreaFixture["puzzle"] {
  const found = fixtures.find((item) => item.name === name);
  if (found === undefined) throw new Error(`areas.json has no case named ${name}`);
  return found.puzzle;
}

/** Three by three without B2: A1 A2 A3, B1 C1 and B3 C2 C3 is the only answer. */
const RING = fixture("Ring, A1 is 3, B1 is 2 and C3 is 3");
/** The same ring in Both, with alternating colors, so tags sit over blue and yellow cells. */
const RING_BOTH = fixture("Both mode, ring with alternation, A1 is 3, B1 is 2 and C3 is 3");
/** Runs and areas together on a row of four, so tags sit over ink and background. */
const RUNS_BOTH = fixture("Both mode, runs, a fixed color and areas need colors and borders");

/** A version 4 borders puzzle as an older copy of the app saved it. */
const OLDER = {
  version: 4,
  title: "Older pairs",
  width: 2,
  height: 2,
  answerMode: "borders",
  holes: [],
  colors: [],
  edges: [[0, 1, "open"]],
  relations: [],
  rules: { alternate: false, regionSize: 2, regionShape: null, runs: null },
};

const areaEditor = (page: Page): Locator => page.getByTestId("area-editor");
const areaInput = (page: Page): Locator => areaEditor(page).getByTestId("area-input");
const tags = (page: Page): Locator => board(page).getByTestId("area-tag");
const tagAt = (page: Page, id: number): Locator => board(page).locator(`[data-testid="area-tag"][data-cell="${id}"]`);
const announcer = (page: Page): Locator => page.getByTestId("announcer");

/** Chooses the Area size cell tool, a checkbox in Borders and a radio button in Both. */
async function chooseAreaTool(page: Page): Promise<void> {
  const tool = page.locator("label.tool", { hasText: "Area size" });
  await tool.click();
  await expect(tool.locator("input")).toBeChecked();
}

/** Opens a cell's area editor with the chosen tool, types a size and saves it. */
async function setArea(page: Page, name: string, size: number): Promise<void> {
  await cell(page, name).click();
  await expect(areaEditor(page)).toBeVisible();
  await expect(areaEditor(page)).toContainText(`Area size at ${name}`);
  await areaInput(page).fill(String(size));
  await areaEditor(page).getByTestId("save-area").click();
  await expect(areaEditor(page)).toHaveCount(0);
}

async function expectSolved(page: Page): Promise<void> {
  await expect(checkStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "good", { timeout: 20_000 });
  await expect(page.getByTestId("solved-badge")).toBeVisible();
}

test("an author adds, inspects, changes and removes sizes on a row of four, with undo", async ({ page }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 4, 1);
  await chooseAnswerMode(page, "Borders");
  await expect(page.getByTestId("area-summary")).toContainText("None yet.");
  await chooseAreaTool(page);

  await cell(page, "A1").click();
  await expect(areaEditor(page)).toBeVisible();
  await expect(areaInput(page)).toBeFocused();
  await expect(areaInput(page)).toHaveValue("");
  await expect(areaEditor(page).getByTestId("remove-area")).toHaveCount(0);
  await page.keyboard.type("1");
  await page.keyboard.press("Enter");
  await expect(areaEditor(page)).toHaveCount(0);
  await expect(announcer(page)).toHaveText("Set area size 1 at A1");
  await expectCell(page, "A1", "area clue; its region has 1 cell");

  await setArea(page, "D1", 3);
  await expect(announcer(page)).toHaveText("Set area size 3 at D1");
  await expect(tags(page)).toHaveCount(2);
  await expect(tagAt(page, 3)).toHaveAttribute("data-size", "3");
  await expect(page.getByTestId("area-summary")).toContainText("2 numbered cells.");
  await expect(page.getByTestId("legend-area")).toBeVisible();

  // Reopening shows the size; Cancel and Escape keep it.
  await cell(page, "A1").click();
  await expect(areaInput(page)).toHaveValue("1");
  await page.keyboard.press("ArrowUp");
  await expect(areaInput(page)).toHaveValue("2");
  await areaEditor(page).getByRole("button", { name: "Cancel" }).click();
  await expect(announcer(page)).toHaveText("Area size at A1 unchanged");
  await cell(page, "A1").click();
  await page.keyboard.press("Escape");
  await expect(areaEditor(page)).toHaveCount(0);
  await expect(tagAt(page, 0)).toHaveAttribute("data-size", "1");

  // A size that cannot be read is refused; one the board cannot hold is kept with a warning.
  await cell(page, "B1").click();
  await areaInput(page).fill("0");
  await expect(areaEditor(page).getByTestId("area-status")).toHaveText("Sizes go from 1 to 64.");
  await page.keyboard.press("Enter");
  await expect(areaEditor(page)).toBeVisible();
  await expect(areaInput(page)).toHaveAttribute("aria-invalid", "true");
  await areaInput(page).fill("9");
  await expect(areaEditor(page).getByTestId("area-status")).toContainText("only 4 active cells");
  await areaEditor(page).getByTestId("save-area").click();
  await expect(page.getByTestId("area-warning")).toContainText("larger than the board's 4 active cells");
  await page.getByRole("button", { name: "Undo: Set area size 9 at B1" }).click();
  await expect(page.getByTestId("area-warning")).toHaveCount(0);

  // Change one size, then remove another; undo brings each back.
  await setArea(page, "A1", 2);
  await expect(announcer(page)).toHaveText("Change area size at A1 from 1 to 2");
  await cell(page, "D1").click();
  await areaEditor(page).getByTestId("remove-area").click();
  await expect(announcer(page)).toHaveText("Remove area size 3 from D1");
  await expect(tags(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Undo: Remove area size 3 from D1" }).click();
  await page.getByRole("button", { name: "Undo: Change area size at A1 from 1 to 2" }).click();
  await expect(tagAt(page, 0)).toHaveAttribute("data-size", "1");
  await expect(tagAt(page, 3)).toHaveAttribute("data-size", "3");

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({ ...NEW_BOARD_FIELDS, answerMode: "borders", areas: [[0, 1], [3, 3]] });
});

test("in Both, a cell's color clue and its size are edited and erased separately", async ({ page }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 1);
  await chooseAnswerMode(page, "Both");
  await chooseTool(page, "Blue clue");
  await cell(page, "A1").click();
  await expectCell(page, "A1", "blue clue");

  // The digit chooses the tool; A on a cell opens its size whatever the tool.
  await cell(page, "A1").press("9");
  await expect(announcer(page)).toHaveText("Cell tool: Area size");
  await expect(page.getByRole("radio", { name: "Area size" })).toBeChecked();
  await setArea(page, "A1", 2);
  await expectCell(page, "A1", "blue clue; its region has 2 cells");

  await chooseTool(page, "Erase");
  await cell(page, "A1").click();
  await expectCell(page, "A1", "no color clue; its region has 2 cells");
  await page.getByRole("button", { name: "Undo: Clear A1" }).click();
  await expectCell(page, "A1", "blue clue; its region has 2 cells");

  // Delete clears the color with a color tool and the size with Area size.
  await chooseAreaTool(page);
  await cell(page, "A1").focus();
  await page.keyboard.press("Delete");
  await expect(announcer(page)).toHaveText("Remove area size 2 from A1");
  await expectCell(page, "A1", "blue clue");

  await chooseTool(page, "Yellow clue");
  await cell(page, "C1").focus();
  await page.keyboard.press("a");
  await expect(areaEditor(page)).toBeVisible();
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await expect(areaEditor(page)).toHaveCount(0);
  await expect(cell(page, "C1")).toBeFocused();
  await expectCell(page, "C1", "no color clue; its region has 2 cells");

  // Colors cannot use sizes: switching warns, removes them, and undo restores them.
  await answerModeButton(page, "Colors").click();
  const confirm = page.getByTestId("confirm-dialog");
  await expect(confirm).toContainText("1 area size clue");
  await confirm.getByRole("button", { name: "Switch and remove" }).click();
  await expect(tags(page)).toHaveCount(0);
  await expect(page.locator("label.tool", { hasText: "Area size" })).toHaveCount(0);
  await cell(page, "A1").press("9");
  await expect(announcer(page)).toHaveText("Area size is not used when players answer with colors only");
  await page.getByRole("button", { name: "Undo: Switch to colors only" }).click();
  await expect(tagAt(page, 2)).toHaveAttribute("data-size", "2");

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({ ...NEW_BOARD_FIELDS, answerMode: "both", colors: [[0, "blue"]], areas: [[2, 2]] });
});

test("sizes stay on their cells through resizing, cutting and undo", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");
  await chooseAreaTool(page);
  await setArea(page, "C1", 2);
  await setArea(page, "B2", 3);

  await page.getByRole("button", { name: "Increase columns" }).click();
  await expectCell(page, "C1", "area clue; its region has 2 cells");
  await expectCell(page, "B2", "area clue; its region has 3 cells");
  await expectCell(page, "D1", "no clue");
  await page.getByRole("button", { name: "Decrease rows" }).click();
  await page.getByRole("button", { name: "Resize and remove" }).click();
  await expect(tags(page)).toHaveCount(1);
  await page.getByRole("button", { name: /^Undo: Resize board to 4 × 1/ }).click();
  await expectCell(page, "B2", "area clue; its region has 3 cells");

  // Cutting removes the size; the Area size tool explains a hole; undo restores both.
  await page.locator("label.tool", { hasText: "Cut / restore" }).click();
  await cell(page, "B2").click();
  await expectCell(page, "B2", "cut out");
  await expect(tags(page)).toHaveCount(1);
  await chooseAreaTool(page);
  await cell(page, "B2").click();
  await expect(areaEditor(page)).toHaveCount(0);
  await expect(announcer(page)).toHaveText("B2 is cut out. Use Cut / restore to bring it back.");
  await page.getByRole("button", { name: "Undo: Cut out B2" }).click();
  await expectCell(page, "B2", "area clue; its region has 3 cells");
});

test("an older file keeps its version until a size is added, and undo returns to it", async ({ page }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, OLDER);
  await setMode(page, "Design");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(OLDER);

  await chooseAreaTool(page);
  await setArea(page, "A2", 2);
  expect((await exportPuzzle(page, testInfo)).json).toEqual({ ...OLDER, version: 5, areas: [[2, 2]] });
  await expect(page.getByTestId("area-warning")).toHaveCount(0);

  await page.getByRole("button", { name: "Undo: Set area size 2 at A2" }).click();
  expect((await exportPuzzle(page, testInfo)).json).toEqual(OLDER);
});

test("sizes survive a draft reload and stay fixed in play, which saves no marks", async ({ page }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, RING);
  await expect(tags(page)).toHaveCount(3);
  await expectCell(page, "A1", "no color needed; its region has 3 cells");

  await page.getByTestId("region-tool-teal").click();
  await cell(page, "A1").click();
  await expectCell(page, "A1", "painted teal; its region has 3 cells");
  await page.reload();
  await expect(board(page)).toBeVisible();
  await expectCell(page, "A1", "painted teal; its region has 3 cells");
  await expect(tagAt(page, 8)).toHaveAttribute("data-size", "3");
  // Keys that edit clues in Design do nothing to sizes in Play.
  await cell(page, "A1").focus();
  await page.keyboard.press("a");
  await expect(areaEditor(page)).toHaveCount(0);

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toEqual(RING);
});

test("a tag never takes a tap meant for its cell", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, RING);
  const box = await tagAt(page, 0).boundingBox();
  expect(box).not.toBeNull();
  const hit = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.getAttribute("aria-label") ?? null,
    [box!.x + box!.width / 2, box!.y + box!.height / 2] as const,
  );
  expect(hit).toMatch(/^Cell A1:/);
  await page.getByTestId("region-tool-blue").click();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expectCell(page, "A1", "painted blue; its region has 3 cells");
});

// ----- Cases that need the engine to read version 5 -----

test("the row of four: 1 and 3 are unique, moving the 3 keeps it, and forcing A1–B1 open breaks it", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 4, 1);
  await chooseAnswerMode(page, "Borders");
  await analyze(page, "multiple");
  await chooseAreaTool(page);
  await setArea(page, "A1", 1);
  await setArea(page, "D1", 3);
  await analyze(page, "unique");

  await cell(page, "D1").click();
  await areaEditor(page).getByTestId("remove-area").click();
  await setArea(page, "B1", 3);
  await analyze(page, "unique");
  await page.getByRole("button", { name: "Undo: Set area size 3 at B1" }).click();
  await page.getByRole("button", { name: "Undo: Remove area size 3 from D1" }).click();

  await page.locator("label.tool", { hasText: "Area size" }).click();
  await setSideClue(page, "A1", "B1", "open");
  await analyze(page, "none");
});

test("on the ring, the number at C3 decides how many answers remain", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, RING);
  await setMode(page, "Design");
  await analyze(page, "unique");
  await chooseAreaTool(page);
  await setArea(page, "C3", 2);
  await analyze(page, "multiple");
  await setArea(page, "C3", 4);
  await analyze(page, "none");
  await cell(page, "C3").click();
  await areaEditor(page).getByTestId("remove-area").click();
  await analyze(page, "multiple");
  await page.getByRole("button", { name: /^Undo: Remove area size 4/ }).click();
  await page.getByRole("button", { name: /^Undo: Change area size at C3 from 2 to 4/ }).click();
  await page.getByRole("button", { name: /^Undo: Change area size at C3 from 3 to 2/ }).click();
  // A repeated 3 keeps the answer; a 2 beside it rules it out.
  await setArea(page, "A2", 3);
  await analyze(page, "unique");
  await setArea(page, "A2", 2);
  await analyze(page, "none");
});

test("a fresh player solves the ring with paint, and another with drawn borders", async ({ page, browser }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, RING);
  await setMode(page, "Design");
  const { file } = await exportPuzzle(page, testInfo);

  await playInFreshBrowser(browser, file, async (player) => {
    await expect(tags(player)).toHaveCount(3);
    for (const [paint, cells] of [
      ["blue", ["A1", "A2", "A3"]],
      ["yellow", ["B1", "C1"]],
      ["teal", ["B3", "C2", "C3"]],
    ] as const) {
      await player.getByTestId(`region-tool-${paint}`).click();
      for (const name of cells) await cell(player, name).click();
    }
    await expectSolved(player);
  });

  await playInFreshBrowser(browser, file, async (player) => {
    await expect(player.getByTestId("region-tool-border")).toBeChecked();
    for (const [first, second] of [
      ["A1", "B1"],
      ["C1", "C2"],
      ["A3", "B3"],
    ] as const) {
      await side(player, first, second).click();
    }
    await expectSolved(player);
  });
});

// ----- Appearance -----

test("tags stay legible over every mark in both themes, on wide and 360px screens", async ({ page }, testInfo) => {
  await openApp(page);
  const project = testInfo.project.name;
  const boards: [string, Record<string, unknown>, (page: Page) => Promise<void>][] = [
    [
      "borders-play",
      RING,
      async (p) => {
        await p.getByTestId("region-tool-blue").click();
        for (const name of ["A1", "A2"]) await cell(p, name).click();
        await p.getByTestId("region-tool-yellow").click();
        await cell(p, "B1").click();
        await p.getByTestId("region-tool-border").click();
        await side(p, "C2", "C3").click();
      },
    ],
    [
      "both-play",
      RING_BOTH,
      async (p) => {
        await cell(p, "C3").click();
        await cell(p, "B1").click();
        await cell(p, "B1").click();
        await side(p, "A1", "B1").click();
      },
    ],
    [
      "runs-play",
      RUNS_BOTH,
      async (p) => {
        await cell(p, "B1").click();
        await cell(p, "D1").click();
      },
    ],
  ];
  for (const [name, puzzle, play] of boards) {
    // Each opened file adds a notice; a reload clears them and keeps the draft.
    await page.reload();
    await openPuzzleData(page, puzzle);
    await play(page);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const width of [project === "desktop" ? 1280 : 412, 360]) {
        await page.setViewportSize({ width, height: 800 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${name} at ${width}px in ${scheme}`).toBeLessThanOrEqual(0);
        const shot = await page.locator(".board-frame").screenshot();
        await testInfo.attach(`${name}-${scheme}-${width}`, { body: shot, contentType: "image/png" });
      }
      const colors = await tags(page).first().evaluate((tag) => {
        const rect = getComputedStyle(tag.querySelector("rect")!).fill;
        const text = getComputedStyle(tag.querySelector("text")!).fill;
        return { rect, text };
      });
      expect(colors.rect).not.toBe(colors.text);
    }
    await page.emulateMedia({ colorScheme: "light" });
  }

  // The editor and the design board at 360px.
  await page.reload();
  await openPuzzleData(page, RING);
  await setMode(page, "Design");
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await chooseAreaTool(page);
  await cell(page, "A1").click();
  await expect(areaEditor(page)).toBeVisible();
  await testInfo.attach("editor-360", { body: await page.screenshot(), contentType: "image/png" });
  const dialogBox = await areaEditor(page).boundingBox();
  expect(dialogBox!.x).toBeGreaterThanOrEqual(0);
  expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(360);
  await page.keyboard.press("Escape");
  await expect(areaEditor(page)).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
