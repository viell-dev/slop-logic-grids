import { expect, test, type Locator, type Page } from "@playwright/test";
import { board, cell, expectCell, openApp, openPuzzleData, setMode, side } from "./helpers";

// The board's side of row and column runs: black ink and white background, clue trays and their
// line states, strokes by mouse, touch and keyboard, the lines that meet at the active cell, and
// the layout of long clues. The shell around run play and authoring is covered in runs.spec.ts.

type Line = (number[] | null)[];

interface RunSpec {
  width: number;
  height: number;
  rows: Line;
  columns: Line;
  ink?: "blue" | "yellow";
  holes?: number[];
  colors?: [number, "blue" | "yellow"][];
  edges?: [number, number, "border" | "open"][];
  answerMode?: "colors" | "both";
  title?: string;
}

function runPuzzle(spec: RunSpec): Record<string, unknown> {
  return {
    version: 4,
    title: spec.title ?? "Run board",
    width: spec.width,
    height: spec.height,
    answerMode: spec.answerMode ?? "colors",
    holes: spec.holes ?? [],
    colors: spec.colors ?? [],
    edges: spec.edges ?? [],
    relations: [],
    rules: {
      alternate: false,
      regionSize: null,
      regionShape: null,
      runs: { ink: spec.ink ?? "blue", rows: spec.rows, columns: spec.columns },
    },
  };
}

/** The issue's original five by five picture, whose column A has no ink. */
const LITTLE_KEY = runPuzzle({
  width: 5,
  height: 5,
  rows: [[2], [1, 1], [2], [1], [2]],
  columns: [[], [1, 1], [1, 3], [1, 1], [1]],
  title: "Little key",
});

function line(page: Page, axis: "row" | "column", index: number): Locator {
  return board(page).getByTestId(`run-${axis}-${index}`);
}

async function expectLine(page: Page, axis: "row" | "column", index: number, state: string, name?: string): Promise<void> {
  await expect(line(page, axis, index)).toHaveAttribute("data-state", state);
  if (name !== undefined) await expect(line(page, axis, index)).toHaveAccessibleName(name);
}

async function center(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("The element has no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drags a mouse through the middles of the named cells with the given button. */
async function dragThrough(page: Page, names: readonly string[], button: "left" | "right" = "left"): Promise<void> {
  // Raw mouse coordinates do not scroll an offscreen cell into view. Scroll once before measuring.
  await board(page).scrollIntoViewIfNeeded();
  const points = [];
  for (const name of names) points.push(await center(cell(page, name)));
  await page.mouse.move(points[0]!.x, points[0]!.y);
  await page.mouse.down({ button });
  for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 6 });
  await page.mouse.up({ button });
}

async function highlighted(page: Page): Promise<string[]> {
  return board(page)
    .locator("[data-highlighted='true']")
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-testid") ?? ""));
}

test("ink in A1 contradicts the empty column at once, and undo and redo bring each state back", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, LITTLE_KEY);
  await expectLine(page, "row", 0, "open", "Row 1 clue 2, still open");
  await expectLine(page, "column", 0, "satisfied", "Column A clue 0, no ink, satisfied if the blanks are background");
  await expectLine(page, "column", 2, "open", "Column C clue 1 3, still open");
  await expect(cell(page, "A1")).toHaveAccessibleDescription(
    "Row 1 clue 2, still open Column A clue 0, no ink, satisfied if the blanks are background",
  );

  await cell(page, "A1").click();
  await expectCell(page, "A1", "ink");
  await expectLine(page, "column", 0, "impossible", "Column A clue 0, no ink, impossible so far");
  await expectLine(page, "row", 0, "open");

  await page.getByTestId("run-undo").click();
  await expectCell(page, "A1", "blank");
  await expectLine(page, "column", 0, "satisfied");
  await expectLine(page, "row", 0, "open");

  await page.getByTestId("run-redo").click();
  await expectCell(page, "A1", "ink");
  await expectLine(page, "column", 0, "impossible");
});

test("holes break runs, fixed colors count, and lines without clues say so", async ({ page }) => {
  await openApp(page);
  // C1 is cut out and E2 is fixed background. Column E needs a run of two it can no longer hold.
  await openPuzzleData(
    page,
    runPuzzle({
      width: 5,
      height: 2,
      holes: [2],
      colors: [[9, "yellow"]],
      rows: [[2, 2], null],
      columns: [[1], [1], [1], [1], [2]],
    }),
  );
  await expectLine(page, "row", 0, "open", "Row 1 clue 2 2, still open");
  await expectLine(page, "row", 1, "unclued", "Row 2 has no clue");
  await expectLine(page, "column", 2, "open");
  await expectLine(page, "column", 4, "impossible", "Column E clue 2, impossible so far");
  await expectCell(page, "E2", "background, fixed");
  await expect(cell(page, "C1")).toHaveCount(0);

  for (const name of ["A1", "B1", "D1", "E1"]) await cell(page, name).click();
  await expectLine(page, "row", 0, "satisfied", "Row 1 clue 2 2, satisfied");
  await expectLine(page, "column", 0, "satisfied", "Column A clue 1, satisfied if the blanks are background");
  await expectLine(page, "column", 4, "impossible");
  await expectLine(page, "row", 1, "unclued");

  // Authors see the same states from the fixed colors alone.
  await setMode(page, "Design");
  await expectLine(page, "column", 4, "impossible", "Column E clue 2, impossible");
  await expectLine(page, "row", 0, "open", "Row 1 clue 2 2, open");
  await expectCell(page, "E2", "yellow clue, background");
});

test("tapping a fixed cell changes nothing, and either color can be the ink", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(
    page,
    runPuzzle({ width: 3, height: 1, ink: "yellow", colors: [[2, "blue"]], rows: [[2]], columns: [[1], [1], []] }),
  );
  await cell(page, "C1").click();
  await expectCell(page, "C1", "background, fixed");
  await cell(page, "A1").click();
  await expectCell(page, "A1", "ink");
  // B and Y name the stored colors: yellow is this puzzle's ink.
  await cell(page, "B1").focus();
  await page.keyboard.press("y");
  await expectCell(page, "B1", "ink");
  await page.keyboard.press("b");
  await expectCell(page, "B1", "background");
  await expect(page.getByTestId("legend-ink")).toContainText("Ink (yellow)");
  await expect(page.getByTestId("legend-background")).toContainText("Background (blue, cross)");
});

test.describe("pointer strokes", () => {
  test.skip(({ isMobile }) => isMobile, "mouse buttons and hover need a desktop pointer");

  test("releasing a canceled press on the same cell does not restore the mark", async ({ page }) => {
    await openApp(page);
    await openPuzzleData(page, LITTLE_KEY);
    const target = cell(page, "A1");
    await target.scrollIntoViewIfNeeded();
    const point = await center(target);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await expectCell(page, "A1", "ink");
    await page.keyboard.press("Escape");
    await expectCell(page, "A1", "blank");
    await page.mouse.up();
    await expectCell(page, "A1", "blank");
    await expect(page.getByTestId("run-undo")).toBeDisabled();

    // A click without a pointer, as from assistive technology, still acts immediately.
    await target.dispatchEvent("click", { detail: 0 });
    await expectCell(page, "A1", "ink");
    await target.press("Space");
    await expectCell(page, "A1", "blank");
  });

  test("a drag inks several cells in one step, and a drag from ink erases only ink", async ({ page }) => {
    await openApp(page);
    await openPuzzleData(page, LITTLE_KEY);
    await dragThrough(page, ["B1", "C1", "D1"]);
    for (const name of ["B1", "C1", "D1"]) await expectCell(page, name, "ink");
    await expect(page.getByTestId("run-undo")).toHaveAccessibleName("Undo: Ink 3 cells");

    await page.getByTestId("run-tool-background").check();
    await dragThrough(page, ["E1", "E2", "E3"]);
    for (const name of ["E1", "E2", "E3"]) await expectCell(page, name, "background");

    // Starting on ink with the ink tool erases ink along the path and leaves background alone.
    await page.getByTestId("run-tool-ink").check();
    await dragThrough(page, ["C1", "D1", "E1"]);
    await expectCell(page, "B1", "ink");
    await expectCell(page, "C1", "blank");
    await expectCell(page, "D1", "blank");
    await expectCell(page, "E1", "background");

    await page.getByTestId("run-undo").click();
    for (const name of ["C1", "D1"]) await expectCell(page, name, "ink");
  });

  test("the right button marks background without opening a menu", async ({ page }) => {
    await openApp(page);
    await openPuzzleData(page, LITTLE_KEY);
    await page.evaluate(() => {
      (window as unknown as { menus: boolean[] }).menus = [];
      window.addEventListener("contextmenu", (event) => {
        (window as unknown as { menus: boolean[] }).menus.push(event.defaultPrevented);
      });
    });
    await dragThrough(page, ["A4", "A5"], "right");
    await expectCell(page, "A4", "background");
    await expectCell(page, "A5", "background");
    const menus = await page.evaluate(() => (window as unknown as { menus: boolean[] }).menus);
    expect(menus.every((prevented) => prevented)).toBe(true);
  });

  test("the row and column under the pointer stand out, and so do a hovered clue's line", async ({ page }) => {
    await openApp(page);
    await openPuzzleData(page, LITTLE_KEY);
    await page.mouse.move(0, 0);
    expect(await highlighted(page)).toEqual([]);
    const c3 = await center(cell(page, "C3"));
    await page.mouse.move(c3.x, c3.y);
    expect((await highlighted(page)).sort()).toEqual(["run-column-2", "run-row-2"]);
    await expect(board(page).locator(".board__run-band")).toHaveCount(2);

    const tray = await line(page, "row", 1).boundingBox();
    await page.mouse.move(tray!.x + 4, tray!.y + tray!.height / 2);
    expect(await highlighted(page)).toEqual(["run-row-1"]);
    await page.mouse.move(0, 0);
    expect(await highlighted(page)).toEqual([]);
  });

  test("a press on a side keeps drawing borders when players also divide regions", async ({ page }) => {
    await openApp(page);
    await openPuzzleData(
      page,
      runPuzzle({ width: 2, height: 1, answerMode: "both", rows: [[1]], columns: [[1], []] }),
    );
    await side(page, "A1", "B1").click();
    await expect(side(page, "A1", "B1")).toHaveAccessibleName(/^Side A1–B1: border/);
    await expectCell(page, "A1", "blank");
    await expectCell(page, "B1", "blank");
    await cell(page, "A1").click({ position: { x: 4, y: 4 } });
    await expectCell(page, "A1", "ink");
  });
});

test("a finger drags ink down a column without scrolling the page", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch input needs a touch screen");
  await openApp(page);
  await openPuzzleData(page, LITTLE_KEY);
  await board(page).scrollIntoViewIfNeeded();
  const client = await page.context().newCDPSession(page);
  const touch = async (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
    client.send("Input.dispatchTouchEvent", { type, touchPoints: point === undefined ? [] : [{ ...point, id: 1 }] });

  const start = await center(cell(page, "C3"));
  const end = await center(cell(page, "C5"));
  const scrolled = await page.evaluate(() => window.scrollY);
  await touch("touchStart", start);
  for (let step = 1; step <= 12; step += 1) {
    await touch("touchMove", { x: start.x, y: start.y + ((end.y - start.y) * step) / 12 });
  }
  await touch("touchEnd");
  for (const name of ["C3", "C4", "C5"]) await expectCell(page, name, "ink");
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await expectLine(page, "column", 2, "open");

  // A swipe on the clue margin still scrolls the page.
  const tray = await line(page, "row", 3).boundingBox();
  const from = { x: tray!.x + 10, y: tray!.y + tray!.height / 2 };
  await touch("touchStart", from);
  for (let step = 1; step <= 12; step += 1) await touch("touchMove", { x: from.x, y: from.y - step * 12 });
  await touch("touchEnd");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrolled);
  await expectCell(page, "A4", "blank");
});

test("the keyboard applies the tool, erases, toggles, and moves the highlighted lines", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, LITTLE_KEY);
  await cell(page, "B2").focus();
  expect((await highlighted(page)).sort()).toEqual(["run-column-1", "run-row-1"]);
  await page.keyboard.press("Space");
  await expectCell(page, "B2", "ink");
  await page.keyboard.press("Space");
  await expectCell(page, "B2", "blank");
  await page.keyboard.press("Enter");
  await expectCell(page, "B2", "ink");
  await page.keyboard.press("Delete");
  await expectCell(page, "B2", "blank");

  await page.keyboard.press("ArrowRight");
  await expect(cell(page, "C2")).toBeFocused();
  expect((await highlighted(page)).sort()).toEqual(["run-column-2", "run-row-1"]);
  await page.keyboard.press("y");
  await expectCell(page, "C2", "background");
  await page.keyboard.press("Backspace");
  await expectCell(page, "C2", "blank");

  await page.keyboard.press("2");
  await expect(page.getByTestId("run-tool-background")).toBeChecked();
  await page.keyboard.press("Space");
  await expectCell(page, "C2", "background");
  await page.keyboard.press("b");
  await expectCell(page, "C2", "ink");

  // Players move only between cells; clues are read, not focused.
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(cell(page, "A2")).toBeFocused();
});

test("authors reach clues from the board edge and open them with Enter or a click", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, LITTLE_KEY);
  await setMode(page, "Design");
  await expectLine(page, "column", 0, "satisfied", "Column A clue 0, no ink, satisfied");

  // Cells keep their design events with the stored colors: B fixes blue, which is this puzzle's ink.
  await cell(page, "A1").focus();
  await page.keyboard.press("b");
  await expectCell(page, "A1", "blue clue, ink");
  await expectLine(page, "column", 0, "impossible");
  await page.keyboard.press("Delete");
  await expectCell(page, "A1", "no clue");

  await page.keyboard.press("ArrowLeft");
  await expect(line(page, "row", 0)).toBeFocused();
  await expect(board(page).getByTestId("focus-ring")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(line(page, "row", 1)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, "A2")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(line(page, "column", 0)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(line(page, "column", 1)).toBeFocused();
  expect(await highlighted(page)).toEqual(["run-column-1"]);

  const editor = page.getByRole("dialog", { name: "Run clues" });
  await page.keyboard.press("Enter");
  await expect(editor).toBeVisible();
  await expect(page.getByTestId("run-input-column-1")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);

  await line(page, "row", 3).click();
  await expect(editor).toBeVisible();
  await expect(page.getByTestId("run-input-row-3")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`ink, background, blank, givens and holes stay distinct, and long clues fit (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openApp(page);
    // Eight ones cannot fit eight cells, but the clue must still show whole beside the board.
    const eight = [1, 1, 1, 1, 1, 1, 1, 1];
    await openPuzzleData(
      page,
      runPuzzle({
        width: 8,
        height: 8,
        holes: [27],
        colors: [
          [9, "blue"],
          [10, "yellow"],
        ],
        edges: [],
        rows: [eight, [2], [1, 1, 1], null, [3, 2], [], [8], [1]],
        columns: [eight, [1], [4, 1], [], null, [2, 2], [1], [6]],
      }),
    );
    await expectLine(page, "row", 0, "impossible");
    await expectLine(page, "column", 0, "impossible");
    await cell(page, "A3").click();
    await page.getByTestId("run-tool-background").check();
    await cell(page, "B3").click();
    await page.mouse.move(0, 0);

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Every number sits inside its tray, in order, without touching the next.
    for (const axis of ["row", "column"] as const) {
      const layout = await line(page, axis, 0).evaluate((target, along) => {
        const tray = target.getBoundingClientRect();
        const group = [...target.closest("svg")!.querySelectorAll(".board__run-clue")].find((element) => {
          const box = element.querySelector(".board__run-tray")!.getBoundingClientRect();
          return Math.abs(box.x - tray.x) < 0.5 && Math.abs(box.y - tray.y) < 0.5;
        })!;
        const numbers = [...group.querySelectorAll(".board__run-number")].map((element) => element.getBoundingClientRect());
        return {
          tray: { left: tray.left, right: tray.right, top: tray.top, bottom: tray.bottom },
          numbers: numbers.map((box) => ({ left: box.left, right: box.right, top: box.top, bottom: box.bottom })),
          along,
        };
      }, axis);
      expect(layout.numbers).toHaveLength(8);
      for (const box of layout.numbers) {
        expect(box.left).toBeGreaterThanOrEqual(layout.tray.left);
        expect(box.right).toBeLessThanOrEqual(layout.tray.right);
        expect(box.top).toBeGreaterThanOrEqual(layout.tray.top);
        expect(box.bottom).toBeLessThanOrEqual(layout.tray.bottom);
        expect(box.bottom - box.top).toBeGreaterThanOrEqual(9);
      }
      // A text box spans the font's ascent and descent, about 1.4 em, while a digit is about 0.72 em
      // tall. Stacked digits clear each other when their middles are more than 0.6 boxes apart.
      for (let index = 1; index < layout.numbers.length; index += 1) {
        const before = layout.numbers[index - 1]!;
        const after = layout.numbers[index]!;
        if (axis === "row") expect(after.left).toBeGreaterThan(before.right);
        else {
          const height = before.bottom - before.top;
          expect((after.top + after.bottom) / 2 - (before.top + before.bottom) / 2).toBeGreaterThan(height * 0.6);
        }
      }
    }

    const size = await cell(page, "E4").boundingBox();
    expect(size!.width).toBeGreaterThanOrEqual(25);

    // Ink is dark and background light in both themes; blank cells sit clearly between them.
    const fills = await board(page).evaluate((svg) => {
      const luminance = (selector: string): number => {
        const element = svg.querySelector(selector);
        const [r, g, b] = (getComputedStyle(element!).fill.match(/\d+(\.\d+)?/g) ?? []).map(Number);
        const linear = (value: number) => {
          const channel = value / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * linear(r!) + 0.7152 * linear(g!) + 0.0722 * linear(b!);
      };
      return {
        ink: luminance(".board__cell--ink"),
        background: luminance(".board__cell--background"),
        blank: luminance(".board__cell--blank"),
      };
    });
    const contrast = (first: number, second: number) => (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    expect(fills.ink).toBeLessThan(0.02);
    expect(fills.background).toBeGreaterThan(0.85);
    expect(contrast(fills.blank, fills.ink)).toBeGreaterThan(1.8);
    expect(contrast(fills.blank, fills.background)).toBeGreaterThan(1.3);
    await expect(board(page).locator(".board__run-cross")).toHaveCount(2);
    await expect(board(page).locator(".board__run-mark .board__pin")).toHaveCount(2);
    await expect(board(page).locator(".board__hole")).toHaveCount(1);
    await expect(page.getByTestId("legend-blank")).toBeVisible();

    await testInfo.attach(`board-${scheme}`, { body: await page.locator(".board-frame").screenshot(), contentType: "image/png" });
  });
}

test("on a very narrow screen the board scrolls sideways instead of the page", async ({ page, isMobile }, testInfo) => {
  test.skip(!isMobile, "measures a phone-sized layout");
  await page.setViewportSize({ width: 320, height: 720 });
  await openApp(page);
  const eight = [1, 1, 1, 1, 1, 1, 1, 1];
  await openPuzzleData(
    page,
    runPuzzle({ width: 8, height: 8, rows: Array(8).fill(eight), columns: Array(8).fill(eight) }),
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const scroller = page.locator(".board-runs-scroll");
  const overflow = await scroller.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(overflow).toBeGreaterThan(0);
  await cell(page, "H8").scrollIntoViewIfNeeded();
  await cell(page, "H8").tap();
  await expectCell(page, "H8", "ink");
  await testInfo.attach("narrow-board", { body: await page.locator(".board-frame").screenshot(), contentType: "image/png" });
});

test("the analysis shows answers in black and white beside their clues", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, LITTLE_KEY);
  await setMode(page, "Design");
  await page.getByTestId("analyze").click();
  const answer = page.locator("svg.board--view.board--runs");
  await expect(answer).toHaveCount(1, { timeout: 20_000 });
  await expect(answer.locator(".board__cell--ink")).toHaveCount(9);
  await expect(answer.locator(".board__cell--background")).toHaveCount(16);
  // Six row numbers and eight column numbers, counting the 0 of the empty column.
  await expect(answer.locator(".board__run-number")).toHaveCount(14);
});
