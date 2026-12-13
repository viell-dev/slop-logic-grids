import { expect, test, type Locator, type Page } from "@playwright/test";
import { dragThrough, exportPuzzle, openApp, openPuzzleData, setMode } from "./helpers";

// Drawing a picture to generate run clues: strokes by mouse, finger and keyboard, fixed cells and
// holes, undo, Cancel, and saving clues without the picture itself.

type Color = "blue" | "yellow";
type Line = number[] | null;

interface PictureSpec {
  width: number;
  height: number;
  ink?: Color;
  rows?: Line[];
  columns?: Line[];
  holes?: number[];
  colors?: [number, Color][];
}

/** A colors puzzle with run clues switched on, as a version 14 file. */
function runPuzzle(spec: PictureSpec) {
  return {
    version: 14,
    title: "Picture",
    width: spec.width,
    height: spec.height,
    answerMode: "colors",
    holes: spec.holes ?? [],
    colors: spec.colors ?? [],
    edges: [],
    relations: [],
    areas: [],
    differences: [],
    shapes: [],
    counts: [],
    chains: [],
    tileRuns: null,
    rules: {
      alternate: false,
      regionSize: null,
      regionShape: null,
      runs: {
        ink: spec.ink ?? "blue",
        rows: spec.rows ?? Array.from({ length: spec.height }, () => null),
        columns: spec.columns ?? Array.from({ length: spec.width }, () => null),
      },
    },
  };
}

interface Saved {
  colors: unknown[];
  holes: unknown[];
  rules: { runs: { ink: Color; rows: Line[]; columns: Line[] } };
}

function editor(page: Page): Locator {
  return page.getByRole("dialog", { name: "Draw picture" });
}

function pictureCell(page: Page, id: number): Locator {
  return editor(page).getByTestId(`picture-cell-${id}`);
}

function clue(page: Page, axis: "row" | "column", index: number): Locator {
  return editor(page).getByTestId(`picture-${axis}-${index}`);
}

/** Opens a puzzle file, switches to Design, and opens the picture editor. */
async function openEditor(page: Page, puzzle: ReturnType<typeof runPuzzle>): Promise<void> {
  await openApp(page);
  await openPuzzleData(page, puzzle);
  await setMode(page, "Design");
  await page.getByTestId("draw-picture").click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page)).toHaveAttribute("data-testid", "picture-editor");
}

test("dense lines stay readable and changes never hide the actions on a short phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 360 });
  const empty = Array.from({ length: 25 }, () => []);
  await openEditor(page, runPuzzle({
    width: 25, height: 25, rows: empty, columns: empty,
    colors: Array.from({ length: 313 }, (_, i) => [2 * i, "blue"]),
  }));
  await page.getByTestId("picture-overview").click();
  await page.getByRole("button", { name: "Go to bottom right" }).press("Enter");
  await expect(pictureCell(page, 624)).toBeInViewport();
  const runs = Array(13).fill("1").join(" ");
  await expect(clue(page, "row", 24)).toContainText("…");
  await expect(page.getByTestId("picture-readout")).toContainText(`Row 25: ${runs}. Column Y: ${runs}.`);
  await editor(page).locator("summary").click();
  for (const [width, height] of [[568, 360], [320, 640]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByTestId("save-picture")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("cancel-picture")).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByTestId("save-picture").click();
  await expect(editor(page)).not.toBeVisible();
  await expect(page.getByTestId("run-row-24")).toHaveAccessibleName(new RegExp(runs));
});

/** Brings a cell to the middle of the board's scroll area, clear of the clue trays. */
async function centerCell(target: Locator): Promise<void> {
  await target.evaluate((element) => element.scrollIntoView({ block: "center", inline: "center" }));
}

/**
 * Draws a straight line of cells in short strokes, scrolling between them, so every stroke starts
 * and ends on cells in view even where the board is larger than the screen.
 */
async function drawLine(page: Page, cells: readonly number[], touch: boolean): Promise<void> {
  for (let start = 0; start < cells.length - 1; start += 4) {
    const end = Math.min(start + 4, cells.length - 1);
    const from = pictureCell(page, cells[start]!);
    const to = pictureCell(page, cells[end]!);
    await centerCell(to);
    await dragThrough(page, [from, to], touch);
    await expect(to).toHaveAttribute("aria-pressed", "true");
  }
}

const range = (from: number, to: number, step = 1): number[] => {
  const result: number[] = [];
  for (let value = from; step > 0 ? value <= to : value >= to; value += step) result.push(value);
  return result;
};

test("a 20 × 15 frame gives full outer lines and 1 1 inside, and the file keeps only the clues", async ({
  page,
  isMobile,
}, testInfo) => {
  const width = 20;
  const height = 15;
  await openEditor(page, runPuzzle({ width, height }));
  await expect(editor(page).getByTestId("picture-changes")).toContainText("adds clues to 35 lines");

  const last = width * height - 1;
  await drawLine(page, range(0, width - 1), isMobile);
  await drawLine(page, range(width - 1, last, width), isMobile);
  await drawLine(page, range(last, last - width + 1, -1), isMobile);
  await drawLine(page, range(last - width + 1, 0, -width), isMobile);

  for (const index of [0, height - 1]) await expect(clue(page, "row", index)).toHaveAttribute("data-clue", "20");
  for (const index of range(1, height - 2)) await expect(clue(page, "row", index)).toHaveAttribute("data-clue", "1 1");
  for (const index of [0, width - 1]) await expect(clue(page, "column", index)).toHaveAttribute("data-clue", "15");
  for (const index of range(1, width - 2)) {
    await expect(clue(page, "column", index)).toHaveAttribute("data-clue", "1 1");
  }
  await expect(clue(page, "row", 0)).toHaveAccessibleName("Row 1: 20");
  await expect(clue(page, "column", width - 1)).toHaveAccessibleName("Column T: 15");
  await expect(pictureCell(page, 21)).toHaveAttribute("aria-pressed", "false");

  await editor(page).getByTestId("save-picture").click();
  await expect(editor(page)).toHaveCount(0);

  const { json } = await exportPuzzle(page, testInfo);
  const saved = json as Saved & Record<string, unknown>;
  const ones = [1, 1];
  expect(saved.rules.runs.rows).toEqual([[20], ...Array.from({ length: height - 2 }, () => ones), [20]]);
  expect(saved.rules.runs.columns).toEqual([[15], ...Array.from({ length: width - 2 }, () => ones), [15]]);
  // The picture is the answer: it must not reach the file as fixed colors or any other field.
  expect(saved.colors).toEqual([]);
  expect(Object.keys(saved).sort()).toEqual(Object.keys(runPuzzle({ width, height })).sort());
});

test("fixed colors and holes stay locked, a hole breaks runs, and replaced clues are named first", async ({
  page,
  isMobile,
}, testInfo) => {
  // Row 1: fixed ink at A1, a hole at D1. Fixed background at B2.
  const puzzle = runPuzzle({
    width: 4,
    height: 3,
    holes: [3],
    colors: [
      [0, "blue"],
      [5, "yellow"],
    ],
    rows: [[2], [1], null],
    columns: [null, null, null, null],
  });
  await openEditor(page, puzzle);

  // A fresh drawing holds only the fixed ink.
  await expect(pictureCell(page, 0)).toHaveAccessibleName("A1: ink, fixed");
  await expect(pictureCell(page, 0)).toHaveAttribute("aria-disabled", "true");
  await expect(pictureCell(page, 5)).toHaveAccessibleName("B2: background, fixed");
  await expect(pictureCell(page, 3)).toHaveAccessibleName("D1: hole");
  for (const id of [1, 2, 4, 6, 7, 8, 9, 10, 11]) await expect(pictureCell(page, id)).toHaveAttribute("aria-pressed", "false");
  await expect(editor(page).getByTestId("picture-changes")).toContainText(
    "Saving replaces the existing clues of row 1 and row 2",
  );
  await expect(editor(page).getByTestId("picture-changes")).toContainText("adds clues to 5 lines");

  // Erasing fixed ink and inking fixed background or a hole change nothing.
  await editor(page).getByTestId("picture-tool-erase").click();
  await dragThrough(page, [pictureCell(page, 0), pictureCell(page, 1)], isMobile);
  await expect(pictureCell(page, 0)).toHaveAttribute("aria-pressed", "true");
  await editor(page).getByTestId("picture-tool-ink").click();
  if (isMobile) await pictureCell(page, 5).tap({ force: true });
  else await pictureCell(page, 5).click({ force: true });
  await expect(pictureCell(page, 5)).toHaveAttribute("aria-pressed", "false");

  // A stroke across the hole inks the cells on either side only.
  await dragThrough(page, [pictureCell(page, 0), pictureCell(page, 3)], isMobile);
  await expect(clue(page, "row", 0)).toHaveAttribute("data-clue", "3");
  await expect(pictureCell(page, 3)).not.toHaveAttribute("aria-pressed");
  await dragThrough(page, [pictureCell(page, 7), pictureCell(page, 11)], isMobile);
  await expect(clue(page, "column", 3)).toHaveAttribute("data-clue", "2");
  await expect(clue(page, "row", 1)).toHaveAttribute("data-clue", "1");
  await expect(clue(page, "row", 1)).toHaveAccessibleName("Row 2: 1");
  await expect(clue(page, "row", 0)).toHaveAccessibleName("Row 1: 3, replaces 2");

  // Undo and redo step back and forth over whole strokes.
  await editor(page).getByTestId("picture-undo").click();
  await expect(pictureCell(page, 11)).toHaveAttribute("aria-pressed", "false");
  await expect(clue(page, "column", 3)).toHaveAttribute("data-clue", "0");
  await editor(page).getByTestId("picture-redo").click();
  await expect(pictureCell(page, 11)).toHaveAttribute("aria-pressed", "true");

  await editor(page).getByTestId("save-picture").click();
  await expect(editor(page)).toHaveCount(0);
  const saved = (await exportPuzzle(page, testInfo)).json as Saved;
  expect(saved.rules.runs.rows).toEqual([[3], [1], [1]]);
  expect(saved.rules.runs.columns).toEqual([[1], [1], [1], [2]]);
  expect(saved.colors).toEqual(puzzle.colors);
  expect(saved.holes).toEqual([3]);

  // The drawing stays in the author's draft across reloads.
  await page.reload();
  await page.getByTestId("draw-picture").click();
  await expect(editor(page)).toBeVisible();
  for (const id of [1, 2, 7, 11]) await expect(pictureCell(page, id)).toHaveAttribute("aria-pressed", "true");
  await expect(editor(page).getByTestId("picture-changes")).toContainText("already match");
});

test("design undo distinguishes two drawings that generate the same clues", async ({ page }) => {
  await openEditor(page, runPuzzle({ width: 2, height: 2 }));
  for (const id of [0, 3]) await pictureCell(page, id).click();
  await page.getByTestId("save-picture").click();
  await page.getByTestId("draw-picture").click();
  await page.getByTestId("picture-clear").click();
  for (const id of [1, 2]) await pictureCell(page, id).click();
  await expect(page.getByTestId("picture-changes")).toContainText("already match");
  await page.getByTestId("save-picture").click();
  await page.getByRole("button", { name: "Undo: Generate clues from picture" }).click();
  await page.getByTestId("draw-picture").click();
  await expect(pictureCell(page, 0)).toHaveAttribute("aria-pressed", "true");
  await expect(pictureCell(page, 1)).toHaveAttribute("aria-pressed", "false");
});

test("Cancel and Escape leave the clues as they were, with or without edits", async ({ page, isMobile }, testInfo) => {
  const puzzle = runPuzzle({ width: 3, height: 2, rows: [[1], null], columns: [[1], null, []] });
  await openEditor(page, puzzle);
  await editor(page).getByTestId("cancel-picture").click();
  await expect(editor(page)).toHaveCount(0);

  await page.getByTestId("draw-picture").click();
  await dragThrough(page, [pictureCell(page, 0), pictureCell(page, 5)], isMobile);
  await expect(clue(page, "row", 1)).not.toHaveAttribute("data-clue", "0");
  await editor(page).getByTestId("cancel-picture").click();
  await expect(editor(page)).toHaveCount(0);

  await page.getByTestId("draw-picture").click();
  await expect(pictureCell(page, 4)).toHaveAttribute("aria-pressed", "false");
  await dragThrough(page, [pictureCell(page, 3), pictureCell(page, 4)], isMobile);
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);

  const saved = (await exportPuzzle(page, testInfo)).json as Saved;
  expect(saved.rules.runs).toEqual(puzzle.rules.runs);
  expect(saved.colors).toEqual([]);
});

test("the keyboard draws from one tab stop with arrows, Space, Delete, undo and redo", async ({ page }) => {
  await openEditor(page, runPuzzle({ width: 4, height: 3 }));
  await expect(pictureCell(page, 0)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(pictureCell(page, 0)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(pictureCell(page, 2)).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(clue(page, "row", 0)).toHaveAttribute("data-clue", "1 1");
  await expect(clue(page, "column", 2)).toHaveAttribute("data-clue", "2");
  const readout = editor(page).getByTestId("picture-readout");
  await expect(readout).toContainText("C2: ink. 3 of 12 cells inked.");
  await expect(readout).toContainText("Row 2: 1. Column C: 2.");

  // The board is a single stop: Tab leaves it and Shift+Tab returns to the same cell.
  await page.keyboard.press("Tab");
  await expect(pictureCell(page, 6)).not.toBeFocused();
  await expect(editor(page).locator("[data-testid^='picture-cell-']:focus")).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(pictureCell(page, 6)).toBeFocused();

  await page.keyboard.press("Delete");
  await expect(pictureCell(page, 6)).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(pictureCell(page, 6)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(pictureCell(page, 6)).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(pictureCell(page, 6)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("End");
  await expect(pictureCell(page, 7)).toBeFocused();

  await editor(page).getByTestId("picture-clear").click();
  for (const id of [0, 2, 6]) await expect(pictureCell(page, id)).toHaveAttribute("aria-pressed", "false");
  await expect(clue(page, "row", 0)).toHaveAttribute("data-clue", "0");
  await editor(page).getByTestId("picture-undo").click();
  await expect(pictureCell(page, 0)).toHaveAttribute("aria-pressed", "true");
});

test("a 25 × 25 board at 360 × 820 keeps its buttons on screen and its far corner within reach", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await openEditor(page, runPuzzle({ width: 25, height: 25 }));
  const area = editor(page).getByTestId("picture-scroll");
  const corner = pictureCell(page, 624);

  for (const id of ["save-picture", "cancel-picture", "picture-undo"]) {
    await expect(editor(page).getByTestId(id)).toBeInViewport({ ratio: 1 });
  }
  const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(pageOverflow).toBeLessThanOrEqual(0);
  // Touch cells stay at least 24 pixels square, so the board scrolls rather than shrinking further.
  const box = await pictureCell(page, 0).boundingBox();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(isMobile ? 24 : 18);

  if (isMobile) {
    // Swipes on the clue trays scroll the board; strokes on the cells draw instead.
    const session = await page.context().newCDPSession(page);
    const swipe = async (target: Locator, xDistance: number, yDistance: number): Promise<void> => {
      const tray = await target.boundingBox();
      const view = await area.boundingBox();
      if (tray === null || view === null) throw new Error("The tray has no box");
      const x = Math.round(Math.max(tray.x, view.x) + 20 - Math.min(0, xDistance));
      const y = Math.round(Math.max(tray.y, view.y) + 12 - Math.min(0, yDistance));
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", step = 0) =>
        session.send("Input.dispatchTouchEvent", {
          type,
          touchPoints:
            type === "touchEnd"
              ? []
              : [{ x: Math.round(x + (xDistance * step) / 10), y: Math.round(y + (yDistance * step) / 10), id: 1 }],
        });
      await touch("touchStart");
      for (let step = 1; step <= 10; step += 1) await touch("touchMove", step);
      await touch("touchEnd");
    };
    const atEnd = () =>
      area.evaluate(
        (element) =>
          element.scrollLeft + element.clientWidth >= element.scrollWidth - 1 &&
          element.scrollTop + element.clientHeight >= element.scrollHeight - 1,
      );
    for (let attempt = 0; attempt < 8 && !(await atEnd()); attempt += 1) {
      await swipe(editor(page).locator(".picture-board__columns"), -200, 0);
      await swipe(editor(page).locator(".picture-board__rows"), 0, -200);
    }
    expect(await atEnd()).toBe(true);
    await session.detach();
    await expect(corner).toBeInViewport({ ratio: 0.9 });
    const target = await corner.boundingBox();
    if (target === null) throw new Error("The far corner has no box");
    await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
  } else {
    await page.keyboard.press("End");
    for (let step = 0; step < 24; step += 1) await page.keyboard.press("ArrowDown");
    await expect(corner).toBeFocused();
    await expect(corner).toBeInViewport({ ratio: 0.9 });
    await page.keyboard.press("Space");
  }
  await expect(corner).toHaveAccessibleName("Y25: ink");
  await expect(clue(page, "row", 24)).toHaveAttribute("data-clue", "1");
  await expect(clue(page, "column", 24)).toHaveAttribute("data-clue", "1");
  await expect(clue(page, "column", 24)).toBeInViewport();
  await expect(editor(page).getByTestId("save-picture")).toBeInViewport({ ratio: 1 });
});

test("a finger drag inks every cell it crosses, and a second finger drops the stroke", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Touch only");
  await openEditor(page, runPuzzle({ width: 6, height: 4 }));
  // A quick drag inks every cell between its ends, not only the ones the touch events land on.
  await dragThrough(page, [pictureCell(page, 0), pictureCell(page, 5)], true);
  for (const id of range(0, 5)) await expect(pictureCell(page, id)).toHaveAttribute("aria-pressed", "true");
  await expect(clue(page, "row", 0)).toHaveAttribute("data-clue", "6");

  const session = await page.context().newCDPSession(page);
  const center = async (id: number) => {
    const box = await pictureCell(page, id).boundingBox();
    if (box === null) throw new Error("The cell has no box");
    return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  };
  const first = await center(6);
  const second = await center(11);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...first, id: 1 }] });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { ...first, id: 1 },
      { ...second, id: 2 },
    ],
  });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
  await expect(pictureCell(page, 6)).toHaveAttribute("aria-pressed", "false");
  await expect(clue(page, "row", 1)).toHaveAttribute("data-clue", "0");
});
