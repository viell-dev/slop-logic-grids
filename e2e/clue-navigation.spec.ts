import { expect, test, type Locator, type Page } from "@playwright/test";
import { board, cell, exportPuzzle, openApp, openPuzzleData, setMode, side } from "./helpers";

// Finding a clue key from the board and getting back, with keys that run for many screens. The
// puzzle has two shapes, 64 counts and three path conditions on a nine-cell board. Count #64 and
// path conditions #1 and #2 share the side A1–B1, and A1 also holds a shape. Every route here only
// moves focus and the view: marks and the puzzle stay as they were.

const elbow = { cells: [[0, 0], [1, 0], [1, 1]], transformations: "rotations" };
const bar = { cells: [[0, 0], [1, 0], [2, 0]], transformations: "rotations" };
const row = (index: number) => ({ target: { kind: "row", index }, color: "blue", count: 1, display: "start" });
const path = (cells: number[], display: "solid" | "dashed") => ({ target: { kind: "path", cells }, color: "yellow", count: 1, display });
const COUNTS = [
  ...[0, 1, 2].map(row),
  ...Array.from({ length: 60 }, (_, index) => path(index % 2 === 0 ? [6, 7] : [7, 8], "solid")),
  path([0, 1, 4], "dashed"),
];
const CHAINS = [
  { cells: [0, 1, 4], steps: ["different", "same"], join: "all", negate: false, display: "solid" },
  { cells: [3, 0, 1], steps: ["same", "different"], join: "any", negate: false, display: "dashed" },
  { cells: [7, 8], steps: ["different"], join: "all", negate: true, display: "solid" },
];
const PUZZLE = {
  version: 9,
  title: "Many clues",
  width: 3,
  height: 3,
  answerMode: "both",
  holes: [],
  colors: [],
  edges: [],
  relations: [],
  areas: [],
  differences: [],
  shapes: [[0, elbow], [8, bar]],
  counts: COUNTS,
  chains: CHAINS,
  rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
};

const announcer = (page: Page): Locator => page.getByTestId("announcer");
const nav = (page: Page): Locator => page.getByTestId("clue-nav");
const keyLink = (page: Page, kind: string): Locator => nav(page).locator(`[data-testid="clue-nav-key"][data-kind="${kind}"]`);
const shownEntry = (page: Page, kind: string): Locator => nav(page).locator(`[data-testid="clue-nav-entry"][data-kind="${kind}"]`);
const stop = (page: Page, kind: string): Locator => nav(page).locator(`[data-testid="clue-nav-clear"][data-kind="${kind}"]`);
const countEntries = (page: Page): Locator => page.getByTestId("count-key-entry");
const chainEntries = (page: Page): Locator => page.getByTestId("chain-key-entry");
const litCount = (page: Page): Locator => board(page).locator('[data-testid="count-path"].is-lit');
const litChain = (page: Page): Locator => board(page).locator('[data-testid="chain-path"].is-lit');

/** Every cell and side as a screen reader names it, which includes each mark. */
const marks = (page: Page): Promise<(string | null)[]> =>
  board(page).getByRole("button").evaluateAll((targets) => targets.map((target) => target.getAttribute("aria-label")));

/** Opens the puzzle for play at a phone or a desktop size, with the file notice out of the way. */
async function start(page: Page, phone: boolean, puzzle: unknown = PUZZLE): Promise<void> {
  await page.setViewportSize(phone ? { width: 360, height: 820 } : { width: 1280, height: 820 });
  await openApp(page);
  await openPuzzleData(page, puzzle);
  await page.getByTestId("notice-info").getByRole("button", { name: "Dismiss" }).click();
  await expect(countEntries(page)).toHaveCount(COUNTS.length);
}

/** Colors B2 and draws a border, then returns the marks. B2 is the place last used on the board. */
async function mark(page: Page): Promise<(string | null)[]> {
  await side(page, "A2", "B2").click();
  await cell(page, "B2").click();
  await expect(cell(page, "B2")).toHaveAccessibleName(/^Cell B2: blue/);
  await expect(side(page, "A2", "B2")).toHaveAccessibleName(/^Side A2–B2: border/);
  return marks(page);
}

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test("narrow layouts keep the keys in tab order and return from settings to the last cell", async ({ page }) => {
  await start(page, true);
  for (const mode of ["Play", "Design"] as const) {
    if (mode === "Design") await setMode(page, mode);
    await cell(page, "A1").focus();
    await page.keyboard.press("ArrowRight");
    const last = cell(page, "B1");
    await expect(last).toBeFocused();
    const link = page.getByTestId("details-link");
    await link.focus();
    await page.keyboard.press("Tab");
    await expect(keyLink(page, "shape")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    const back = page.getByRole("complementary").getByRole("button", { name: "Back to board" });
    await expect(back).toBeFocused();
    await expect(back).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press("Enter");
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 0.99 });
  }

  const key = keyLink(page, "chain");
  await key.focus();
  await page.setViewportSize({ width: 1280, height: 820 });
  await expect(page.getByTestId("details-link")).toHaveCount(0);
  await expect(key).toBeFocused();
  await expect(key).toBeInViewport({ ratio: 0.99 });
});

test("returning to a path longer than the screen keeps its focused Show button visible", async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 360, height: 820 } : { width: 740, height: 360 });
  await openApp(page);
  // Snake across the board so the entry lists all 63 comparisons.
  const cells = Array.from({ length: 64 }, (_, i) => (i & 8) ? i ^ 7 : i);
  const steps = cells.slice(1).map((_, i) => i % 2 ? "same" : "different");
  await openPuzzleData(page, {
    ...PUZZLE, title: "Long path", width: 8, height: 8, answerMode: "colors",
    shapes: [], counts: [], chains: [{ ...CHAINS[0], cells, steps }],
  });
  const show = page.getByTestId("show-chain");
  await show.click();
  await expect(shownEntry(page, "chain")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(show).toBeFocused();
  await expect(show).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("entry-to-board")).toBeInViewport({ ratio: 1 });
});

test("the last of 64 counts is shown from its entry and returned to by keyboard", async ({ page, isMobile }) => {
  await start(page, isMobile);
  const before = await mark(page);
  const last = countEntries(page).last();
  const show = last.getByTestId("show-count");

  await show.focus();
  await page.keyboard.press("Enter");
  await expect(show).toHaveAttribute("aria-pressed", "true");
  await expect(litCount(page)).toHaveAttribute("data-index", "63");
  await expect(announcer(page)).toContainText("Showing count #64:");
  // The board is back in view, and focus came with it: the way back to the entry is one key away.
  await expect(cell(page, "A1")).toBeInViewport();
  await expect(shownEntry(page, "count")).toBeFocused();
  await expect(shownEntry(page, "count")).toBeInViewport({ ratio: 0.99 });
  await expect(shownEntry(page, "count")).toHaveAccessibleName("Count #64 shown on the board, go to its key entry");
  await expect(show).not.toBeInViewport();

  await page.keyboard.press("Enter");
  await expect(show).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await expect(show).toHaveAttribute("aria-pressed", "true");

  // From the entry, the board is one Tab away, at the cell that was last used.
  await page.keyboard.press("Tab");
  await expect(last.getByTestId("entry-to-board")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cell(page, "B2")).toBeFocused();
  await expect(cell(page, "B2")).toBeInViewport({ ratio: 0.99 });
  await expect(litCount(page)).toHaveAttribute("data-index", "63");

  // Stop leaves focus on the row, on the link to the same key.
  await stop(page, "count").focus();
  await expect(stop(page, "count")).toHaveAccessibleName("Stop showing count #64");
  await page.keyboard.press("Enter");
  await expect(announcer(page)).toHaveText("Stopped showing count #64");
  await expect(litCount(page)).toHaveCount(0);
  await expect(shownEntry(page, "count")).toHaveCount(0);
  await expect(keyLink(page, "count")).toBeFocused();
  await expect(show).toHaveAttribute("aria-pressed", "false");

  expect(await marks(page)).toEqual(before);
  await expectNoSidewaysScroll(page);
});

test("the last of 64 counts is shown from its entry and returned to by touch", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Touch needs the phone project.");
  await start(page, true);
  await side(page, "A2", "B2").tap();
  await cell(page, "B2").tap();
  await expect(cell(page, "B2")).toHaveAccessibleName(/^Cell B2: blue/);
  const before = await marks(page);
  const last = countEntries(page).last();

  await last.getByTestId("show-count").tap();
  await expect(litCount(page)).toHaveAttribute("data-index", "63");
  await expect(cell(page, "A1")).toBeInViewport();
  await expect(shownEntry(page, "count")).toBeInViewport({ ratio: 0.99 });
  await expect(last).not.toBeInViewport();

  await shownEntry(page, "count").tap();
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await expect(last.getByTestId("show-count")).toHaveAttribute("aria-pressed", "true");

  await last.getByTestId("entry-to-board").tap();
  await expect(cell(page, "B2")).toBeInViewport({ ratio: 0.99 });
  await expect(last).not.toBeInViewport();

  await stop(page, "count").tap();
  await expect(litCount(page)).toHaveCount(0);
  await expect(shownEntry(page, "count")).toHaveCount(0);

  // A path condition at the far end of the page works the same way.
  const condition = chainEntries(page).last();
  await condition.getByTestId("show-chain").tap();
  await expect(litChain(page)).toHaveAttribute("data-index", "2");
  await expect(cell(page, "A1")).toBeInViewport();
  await shownEntry(page, "chain").tap();
  await expect(condition).toBeInViewport({ ratio: 0.99 });

  // Each key starts one tap from the board and offers the way back.
  await condition.getByTestId("entry-to-board").tap();
  for (const kind of ["shape", "count", "chain"] as const) {
    await keyLink(page, kind).tap();
    const key = page.getByTestId(`${kind}-key`);
    await expect(key.getByRole("heading")).toBeInViewport({ ratio: 0.99 });
    await key.getByTestId("key-to-board").tap();
    await expect(cell(page, "A1")).toBeInViewport();
  }

  expect(await marks(page)).toEqual(before);
  await expectNoSidewaysScroll(page);
});

test("I steps through the clues sharing a cell without leaving it, and each leads to its entry and back", async ({ page, isMobile }) => {
  await start(page, isMobile);
  const before = await mark(page);
  const a1 = cell(page, "A1");

  await a1.focus();
  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("A1: its region is shape A");
  await expect(announcer(page)).toContainText("2 counts through it: #1,");
  await expect(announcer(page)).toContainText("2 path conditions through it: #1,");
  await expect(announcer(page)).toContainText("Showing count #1; press I again for the next.");
  // The keys are long, so the view stays on the cell and the row names what is shown.
  await expect(a1).toBeFocused();
  await expect(a1).toBeInViewport({ ratio: 0.99 });
  await expect(shownEntry(page, "shape")).toHaveText(/Shape A/);
  await expect(shownEntry(page, "count")).toHaveText(/^\s*Count #1 /);
  await expect(countEntries(page).first()).toHaveClass(/is-lit/);

  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("Showing count #64;");
  await expect(litCount(page)).toHaveAttribute("data-index", "63");
  await expect(shownEntry(page, "count")).toHaveText(/^\s*Count #64 /);
  await expect(a1).toBeFocused();
  await expect(a1).toBeInViewport({ ratio: 0.99 });

  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("Showing path condition #1;");
  await expect(litChain(page)).toHaveAttribute("data-index", "0");
  await expect(litCount(page)).toHaveCount(0);
  await expect(shownEntry(page, "count")).toHaveCount(0);
  await expect(shownEntry(page, "chain")).toHaveText(/^\s*Path condition #1 /);

  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("Showing path condition #2;");
  await expect(litChain(page)).toHaveAttribute("data-index", "1");
  await expect(a1).toBeFocused();

  // To the condition's entry and back to the same cell, where I carries on from where it was.
  await shownEntry(page, "chain").focus();
  await page.keyboard.press("Enter");
  const second = chainEntries(page).nth(1);
  await expect(second.getByTestId("show-chain")).toBeFocused();
  await expect(second).toBeInViewport({ ratio: 0.99 });
  await expect(second).toHaveClass(/is-lit/);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(a1).toBeFocused();
  await expect(a1).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press("i");
  await expect(announcer(page)).toContainText("Showing count #1;");
  await expect(shownEntry(page, "chain")).toHaveCount(0);

  // The shape's entry and the start of each key are as close.
  await shownEntry(page, "shape").focus();
  await page.keyboard.press("Enter");
  const shape = page.locator('[data-testid="shape-key-entry"][data-letter="A"]');
  await expect(shape.getByTestId("show-shape")).toBeFocused();
  await expect(shape.getByTestId("show-shape")).toHaveAttribute("aria-pressed", "true");
  await shape.getByTestId("entry-to-board").click();
  await expect(a1).toBeFocused();
  for (const [kind, name] of [["shape", "Shape key, 2 shapes"], ["count", "Count key, 64 counts"], ["chain", "Path condition key, 3 path conditions"]] as const) {
    await expect(keyLink(page, kind)).toHaveAccessibleName(name);
    await keyLink(page, kind).focus();
    await page.keyboard.press("Enter");
    const key = page.getByTestId(`${kind}-key`);
    await expect(key.getByRole("heading")).toBeFocused();
    await expect(key.getByRole("heading")).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press("Tab");
    await expect(key.getByTestId("key-to-board")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(a1).toBeFocused();
    await expect(a1).toBeInViewport({ ratio: 0.99 });
  }

  expect(await marks(page)).toEqual(before);
});

test("a clue that is removed, renumbered, undone or replaced leaves nothing shown and focus in place", async ({ page, isMobile }, testInfo) => {
  await start(page, isMobile);
  await setMode(page, "Design");
  // Opening the file is the only step an author can undo, before and after looking around.
  const undo = page.getByRole("button", { name: /^Undo/ });
  await expect(undo).toHaveAccessibleName("Undo: Open “Many clues”");
  const saved = (await exportPuzzle(page, testInfo)).json;

  // Looking around changes nothing an author could undo or save.
  await countEntries(page).last().getByTestId("show-count").click();
  await expect(shownEntry(page, "count")).toHaveText(/^\s*Count #64 /);
  await page.locator('[data-testid="shape-key-entry"][data-letter="B"]').getByTestId("show-shape").click();
  await expect(shownEntry(page, "shape")).toHaveText(/Shape B/);
  await expect(announcer(page)).toHaveText("Showing shape B on the board");
  await expect(undo).toHaveAccessibleName("Undo: Open “Many clues”");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(saved);

  // The mode changes what an entry offers, not which clue is shown.
  await setMode(page, "Play");
  await expect(shownEntry(page, "count")).toHaveText(/^\s*Count #64 /);
  await expect(litCount(page)).toHaveAttribute("data-index", "63");
  await setMode(page, "Design");

  // Removing the shown clue takes its chip away and moves focus to the entry now last.
  const remove = countEntries(page).last().getByTestId("remove-count");
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(countEntries(page)).toHaveCount(63);
  await expect(shownEntry(page, "count")).toHaveCount(0);
  await expect(shownEntry(page, "shape")).toHaveCount(0);
  await expect(litCount(page)).toHaveCount(0);
  await expect(countEntries(page).last().getByTestId("show-count")).toBeFocused();
  await expect(keyLink(page, "count")).toHaveAccessibleName("Count key, 63 counts");

  // Removing an earlier clue renumbers the rest, so the one that was shown is let go.
  await countEntries(page).nth(4).getByTestId("show-count").click();
  await expect(shownEntry(page, "count")).toHaveText(/^\s*Count #5 /);
  await countEntries(page).first().getByTestId("remove-count").focus();
  await page.keyboard.press("Enter");
  await expect(countEntries(page)).toHaveCount(62);
  await expect(shownEntry(page, "count")).toHaveCount(0);
  await expect(countEntries(page).locator(".is-lit, [aria-pressed='true']")).toHaveCount(0);
  await expect(countEntries(page).first().getByTestId("show-count")).toBeFocused();

  // Undo from the row: the chip goes, and focus stays on the row.
  await chainEntries(page).first().getByTestId("show-chain").click();
  await shownEntry(page, "chain").focus();
  await page.keyboard.press("Control+z");
  await expect(countEntries(page)).toHaveCount(63);
  await expect(shownEntry(page, "chain")).toHaveCount(0);
  await expect(litChain(page)).toHaveCount(0);
  await expect(keyLink(page, "chain")).toBeFocused();

  // Removing the last condition returns to the board, since its key is gone.
  for (let left = 3; left > 0; left -= 1) {
    await chainEntries(page).last().getByTestId("remove-chain").focus();
    await page.keyboard.press("Enter");
    await expect(chainEntries(page)).toHaveCount(left - 1);
  }
  await expect(keyLink(page, "chain")).toHaveCount(0);
  await expect(board(page).locator(":focus")).toHaveCount(1);

  // Another puzzle never inherits what was shown, and a puzzle without keys has no row.
  await countEntries(page).first().getByTestId("show-count").click();
  await expect(shownEntry(page, "count")).toHaveCount(1);
  await openPuzzleData(page, { ...PUZZLE, title: "One count", shapes: [], chains: [], counts: [row(0)] });
  await expect(countEntries(page)).toHaveCount(1);
  await expect(shownEntry(page, "count")).toHaveCount(0);
  await expect(keyLink(page, "count")).toHaveAccessibleName("Count key, 1 count");
  await expect(keyLink(page, "shape")).toHaveCount(0);
  await expect(keyLink(page, "chain")).toHaveCount(0);
  await openPuzzleData(page, { ...PUZZLE, title: "No keys", shapes: [], chains: [], counts: [] });
  await expect(nav(page)).toHaveCount(0);
});
