import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { analysisStatus, cell, checkStatus, chooseTool, openApp, openPuzzleData, setMode } from "./helpers";

// Where the controls for each turn or edit sit: right after the board on narrow screens, beside it
// at the top of the side panel on wide ones, and beside the board on a short landscape screen.
// One set of controls moves between those places, so focus and state survive a resize.

type Mode = "Design" | "Play";
type Size = { width: number; height: number };

const PHONE: Size = { width: 360, height: 820 };
const DESKTOP: Size = { width: 1280, height: 820 };
const LANDSCAPE: Size = { width: 800, height: 360 };

function example(name: string): Record<string, unknown> {
  const path = fileURLToPath(new URL(`../examples/${name}.logic-grid.json`, import.meta.url));
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

const controls = (page: Page): Locator => page.getByTestId("board-controls");
const boardFrame = (page: Page): Locator => page.locator("#board");
const primary = (page: Page, mode: Mode): Locator => page.getByTestId(mode === "Play" ? "check" : "analyze");

async function box(target: Locator): Promise<{ top: number; bottom: number }> {
  const found = await target.boundingBox();
  if (found === null) throw new Error("The target has no box");
  return { top: found.y, bottom: found.y + found.height };
}

async function open(page: Page, size: Size, puzzle: Record<string, unknown>, mode: Mode = "Play"): Promise<void> {
  await page.setViewportSize(size);
  await openApp(page);
  // The notice stays open, as it does for someone who just opened a file.
  await openPuzzleData(page, puzzle);
  if (mode === "Design") await setMode(page, mode);
}

/** Brings the board's top edge to the top of the screen, then expects the board and the action fully in view. */
async function expectTogether(page: Page, mode: Mode): Promise<void> {
  await boardFrame(page).evaluate((element) => element.scrollIntoView({ block: "start" }));
  await expect(boardFrame(page)).toBeInViewport({ ratio: 0.99 });
  await expect(primary(page, mode)).toBeInViewport({ ratio: 0.99 });
}

async function scrollTop(page: Page): Promise<number> {
  return page.evaluate(() => Math.round(window.scrollY));
}

async function noSidewaysScroll(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** A tap on touch screens and a click elsewhere. */
async function press(page: Page, target: Locator, hasTouch: boolean, times = 1): Promise<void> {
  for (let index = 0; index < times; index += 1) {
    if (hasTouch) await target.tap();
    else await target.click();
  }
}

for (const size of [PHONE, DESKTOP, LANDSCAPE]) {
  for (const name of ["shared-step", "one-repeat", "around-the-bend"]) {
    for (const mode of ["Play", "Design"] as const) {
      test(`${name} in ${mode} at ${size.width}×${size.height} fits the board and its action on one screen`, async ({ page }) => {
        await open(page, size, example(name), mode);
        await expect(controls(page)).toHaveCount(1);
        await expect(primary(page, mode)).toHaveCount(1);
        await expectTogether(page, mode);
        await noSidewaysScroll(page);
      });
    }
  }
}

for (const size of [PHONE, DESKTOP]) {
  test(`at ${size.width}×${size.height} a player checks an unfinished, a solved and a changed answer beside the board`, async ({
    page,
    hasTouch,
  }) => {
    await open(page, size, example("shared-step"));
    await expectTogether(page, "Play");
    const verdict = checkStatus(page).locator("[data-verdict]");

    await press(page, primary(page, "Play"), hasTouch);
    await expect(verdict).toHaveAttribute("data-verdict", "warn");
    await expect(verdict).toBeInViewport({ ratio: 0.99 });
    await expect(boardFrame(page)).toBeInViewport();

    // The unique answer: A1, A2 and B2 blue; B1, C1 and C2 yellow (two taps).
    for (const [name, taps] of [["B1", 2], ["C1", 2], ["A2", 1], ["B2", 1], ["C2", 2]] as const) {
      await press(page, cell(page, name), hasTouch, taps);
    }
    await press(page, primary(page, "Play"), hasTouch);
    await expect(verdict).toHaveAttribute("data-verdict", "good", { timeout: 20_000 });
    await expect(verdict).toBeInViewport({ ratio: 0.99 });
    await expect(boardFrame(page)).toBeInViewport();

    // A stroke after the result invalidates it without moving the page.
    const before = await scrollTop(page);
    await press(page, cell(page, "C2"), hasTouch);
    await expect(verdict).not.toHaveAttribute("data-verdict", "good");
    expect(await scrollTop(page)).toBe(before);
  });

  test(`at ${size.width}×${size.height} an author analyzes, edits and analyzes again beside the board`, async ({ page, hasTouch }) => {
    await open(page, size, example("shared-step"), "Design");
    await expectTogether(page, "Design");
    const verdict = analysisStatus(page).locator("[data-verdict]");

    await press(page, primary(page, "Design"), hasTouch);
    await expect(verdict).toHaveAttribute("data-verdict", "unique", { timeout: 20_000 });
    await expect(verdict).toBeInViewport({ ratio: 0.99 });
    await expect(boardFrame(page)).toBeInViewport();

    await chooseTool(page, "Yellow clue");
    // A wrapped toolbar can put part of C2 below the fold. Measure the edit only after
    // Playwright has scrolled the target into view.
    const target = cell(page, "C2");
    await target.scrollIntoViewIfNeeded();
    const before = await scrollTop(page);
    await press(page, target, hasTouch);
    await expect(verdict).toHaveAttribute("data-verdict", "outdated");
    expect(await scrollTop(page)).toBe(before);

    await press(page, page.getByTestId("analyze"), hasTouch);
    await expect(verdict).toHaveAttribute("data-verdict", "unique", { timeout: 20_000 });
    await expect(verdict).toBeInViewport({ ratio: 0.99 });
  });
}

/** Shared step with 64 count clues, most of them crowded onto paths that start at A1. */
function crowded(): Record<string, unknown> {
  const puzzle = example("shared-step");
  const paths = [[0, 1], [0, 3], [0, 1, 2], [0, 1, 4], [0, 3, 4], [0, 1, 4, 5]];
  const counts = [...(puzzle.counts as unknown[])];
  for (let index = 0; counts.length < 64; index += 1) {
    counts.push({
      color: index % 2 === 0 ? "blue" : "yellow",
      count: index % 3,
      target: { kind: "path", cells: paths[index % paths.length] },
      display: index % 4 < 2 ? "solid" : "dashed",
    });
  }
  return { ...puzzle, counts };
}

for (const size of [PHONE, DESKTOP]) {
  for (const mode of ["Play", "Design"] as const) {
    test(`at ${size.width}×${size.height} in ${mode} 64 counts leave the action as close to the board`, async ({ page }) => {
      const measure = async (): Promise<number> => {
        const action = await box(primary(page, mode));
        // Narrow screens: the gap below the board. Wide screens: the action's place atop the side panel.
        return size === PHONE ? action.top - (await box(boardFrame(page))).bottom : action.top;
      };
      await open(page, size, example("shared-step"), mode);
      const plain = await measure();
      await open(page, size, crowded(), mode);
      await expect(page.getByTestId("count-key")).toBeVisible();
      expect(Math.abs((await measure()) - plain)).toBeLessThanOrEqual(1);
      await expectTogether(page, mode);
    });
  }
}

function runBoard(): Record<string, unknown> {
  const line = [2, 3];
  return {
    version: 4,
    title: "Eight by eight",
    width: 8,
    height: 8,
    answerMode: "colors",
    holes: [],
    colors: [],
    edges: [],
    relations: [],
    rules: {
      alternate: false,
      regionSize: null,
      regionShape: null,
      runs: { ink: "blue", rows: Array(8).fill(line), columns: Array(8).fill(line) },
    },
  };
}

function regionBoard(): Record<string, unknown> {
  return {
    version: 4,
    title: "Ring with a cutout",
    width: 3,
    height: 3,
    answerMode: "borders",
    holes: [4],
    colors: [],
    edges: [],
    relations: [],
    rules: { alternate: false, regionSize: 2, regionShape: null, runs: null },
  };
}

for (const size of [PHONE, DESKTOP]) {
  test(`at ${size.width}×${size.height} an 8×8 run board keeps its tools, undo and Check at hand`, async ({ page, hasTouch }) => {
    await open(page, size, runBoard());
    await expect(page.getByRole("button", { name: /^Undo/ })).toBeVisible();
    await press(page, cell(page, "A1"), hasTouch);
    if (size === PHONE) {
      // A board taller than the screen may scroll; the controls still start right below it.
      const gap = (await box(controls(page))).top - (await box(boardFrame(page))).bottom;
      expect(gap).toBeLessThanOrEqual(24);
    } else {
      await expectTogether(page, "Play");
    }
    await press(page, primary(page, "Play"), hasTouch);
    const verdict = checkStatus(page).locator("[data-verdict]");
    // Blank cells may count as background here, so the verdict is unfinished or wrong.
    await expect(verdict).toHaveAttribute("data-verdict", /^(warn|bad)$/);
    await expect(verdict).toBeInViewport({ ratio: 0.99 });
    await noSidewaysScroll(page);
  });

  test(`at ${size.width}×${size.height} a region board with a cutout checks beside the board`, async ({ page, hasTouch }) => {
    await open(page, size, regionBoard());
    await expect(page.getByRole("button", { name: /^Undo/ })).toBeVisible();
    await expectTogether(page, "Play");
    await press(page, primary(page, "Play"), hasTouch);
    const verdict = checkStatus(page).locator("[data-verdict]");
    await expect(verdict).toBeVisible();
    await expect(verdict).toBeInViewport({ ratio: 0.99 });
    await noSidewaysScroll(page);
  });
}

test("one set of controls moves between layouts and keeps focus", async ({ page }) => {
  await open(page, PHONE, example("shared-step"));
  const slot = page.locator("#board-controls-slot");
  await expect(page.locator("#board + [data-testid='board-controls']")).toHaveCount(1);
  await primary(page, "Play").focus();

  await page.setViewportSize(DESKTOP);
  await expect(slot.getByTestId("board-controls")).toHaveCount(1);
  await expect(primary(page, "Play")).toHaveCount(1);
  await expect(primary(page, "Play")).toBeFocused();

  await page.setViewportSize(PHONE);
  await expect(page.locator("#board + [data-testid='board-controls']")).toHaveCount(1);
  await expect(slot.getByTestId("board-controls")).toHaveCount(0);
  await expect(primary(page, "Play")).toBeFocused();

  // A result survives the move too.
  await primary(page, "Play").click();
  await expect(checkStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "warn");
  await page.setViewportSize(DESKTOP);
  await expect(checkStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "warn");
});

test("on a narrow screen the keyboard reaches Check right after the board, before the keys", async ({ page }) => {
  await open(page, PHONE, example("shared-step"));
  await cell(page, "B1").focus();
  let reached = false;
  for (let step = 0; step < 12 && !reached; step += 1) {
    await page.keyboard.press("Tab");
    const where = await page.evaluate(() => {
      const active = document.activeElement;
      if (active?.matches("[data-testid='check']")) return "check";
      if (active?.closest("[data-testid='count-key'], [data-testid='chain-key'], .legend, .keyboard-help")) return "key";
      return "other";
    });
    expect(where).not.toBe("key");
    reached = where === "check";
  }
  expect(reached).toBe(true);
});

test("Analyze keeps keyboard focus while it runs and when it finishes", async ({ page }) => {
  await open(page, DESKTOP, example("shared-step"), "Design");
  await page.getByTestId("analyze").focus();
  await page.keyboard.press("Enter");
  await expect(analysisStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "unique", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Analyze again" })).toBeFocused();
});

test("on a narrow screen a link below the controls leads to the rules", async ({ page, hasTouch }) => {
  await open(page, PHONE, example("shared-step"));
  const link = page.getByTestId("details-link");
  await expect(link).toHaveText("Read the rules");
  await press(page, link, hasTouch);
  const details = page.getByRole("complementary", { name: "Play controls" });
  await expect(details).toBeFocused();
  await expect(details.getByRole("heading", { name: "Rules" })).toBeInViewport();

  await setMode(page, "Design");
  await expect(link).toHaveText("Board, answer and rule settings");
  await page.setViewportSize(DESKTOP);
  // Beside the board the settings are already in view, so the link goes away.
  await expect(link).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`the controls match the side panel in the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, PHONE, example("shared-step"));
    const background = (target: Locator) => target.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(await background(controls(page))).toBe(await background(page.locator("aside.panel")));
  });
}

test("with large text the controls still follow the board without sideways scrolling", async ({ page }) => {
  await open(page, PHONE, example("shared-step"));
  await page.addStyleTag({ content: "body { font-size: 24px !important; }" });
  await noSidewaysScroll(page);
  const gap = (await box(controls(page))).top - (await box(boardFrame(page))).bottom;
  expect(gap).toBeLessThanOrEqual(24);
  await expectTogether(page, "Play");
});

test("at 200% zoom on a 1280×820 screen the controls sit beside the board", async ({ page }) => {
  await open(page, { width: 640, height: 410 }, example("around-the-bend"));
  await expectTogether(page, "Play");
  const board = await boardFrame(page).boundingBox();
  const dock = await controls(page).boundingBox();
  expect(dock!.x).toBeGreaterThan(board!.x + board!.width - 1);
  await noSidewaysScroll(page);
});
